# Changelog

Every change that matters to whoever deploys or calls the service. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Removed

- The outcome of a job that left it in `MISSING_INFORMATION`, which no job ever gave: a record
  that its provider does not have ends its job as done, skipped or refused. The status is no
  longer written, and stays in the database so that old processes and rows keep working.

### Added

- `OutsideRateLimit`: a public route an extension serves to clients that share an address and
  keep their own pace can be left out of `RATE_LIMIT_PER_MINUTE`, as the health routes are.
- `HEAD /v1/content/{token}` tells what a read grant gives (type, size of the original,
  `Accept-Ranges`) with the checks and refusals of `GET`, without counting a use, asking the
  provider for an address or reading the content.
- A read streamed through the service serves one range of bytes: `Range` answers `206` with
  `Content-Range`, and a range outside the content `416 range_not_satisfiable` without counting a
  use; several ranges or another unit are ignored. Every object store module reads ranges, and Bunny
  Stream passes them on to its pull zone.
- `GET /v1/files/{uuid}/attachments/{kind}/{key}` answers `304` to an `If-None-Match` that names
  its `ETag`.
- The order `store_attachment` is refused with `superseded` when the attachment holds a write
  asked for after it (the `fired_at` of its order, or when the API wrote it), so the newest wins
  whatever order the orders arrive in. Migration `20261217090000_attachment_fired_at` adds the
  nullable column `attachment.fired_at`; nothing is dropped.

- The order `revoke_read_grant` revokes one grant, or up to 100, that an `issue_read_grant` of
  the same requester, signed by the same key, was issued, in the libraries
  `ORDER_REQUESTER_LIBRARIES` gives it. It is answered once with `read_grant_revoked` (with
  `revoked_at` per grant and `not_found`) or `read_grant_revocation_refused`
  (`grant_not_found`, `invalid_order`, `retries_exhausted`), and keeps the instant of the first
  revocation. Grants now keep the `requester` of the order that issued them; those issued
  before keep none and are revoked through the API only.
- Job `PROVIDER_ORPHAN_CLEANUP`: queued as soon as a provider reserves a new file, due ten
  minutes later by the database clock and cancelled when the file is finished; it removes what
  was reserved when the process stopped in between.
- Job `PROVIDER_OBJECT_DELETION`: queued with every deletion of a file and cancelled when the
  provider removes the content at once; otherwise it removes it later, trying again until the
  provider confirms.
- `GET /v1/operations/metrics` reports `dropped.audit_lines` and `dropped.provider_call_rows`:
  what the process answering could not write and dropped since it started.

### Changed

- The worker, the pool and the queue tables are tuned for a bulk: every connection opens with `jit=off` (not behind PgBouncer, where it is set for the
  role); the claim of every kind updates the rows it picked by an array of ids, so the planner
  never reads the whole queue to join them; a kind the queue had none of is not asked for again
  for a second unless a job that feeds it ends (`feeds` of each route); a single result is written
  in one statement without a transaction around it; the queue counts of the operations read only
  the open jobs, and the bus figures only those of the namespace of the service. The process queue, the files, their read grants and attachments, and the outbox and inbox are analyzed after 2 % of their rows change and vacuumed after 5 % (migration `20261217130000_autovacuum_for_queues`, storage settings only). Measured with 50 000 files: the claim of every kind 11.3 ms → 8.9 ms, the queue counts 32 ms → 5.2 ms.
- Fewer commits for the same work: the outbox claims a batch in one statement and writes the
  confirmed publications together, the metric events of the bus are written in batches, and a
  worker claims every kind of work in one statement and writes back the jobs that ended together.
  See the study of performance.
- The service names no other service: the examples of the AsyncAPI contract, the guides, the event
  reference, `.env.example` (`ORDER_REQUESTER_LIBRARIES=example-requester=bunny-stream/100001`),
  the help of `keys --types` and the tests name an invented requester, `example-requester`, and
  describe what a requester does in general terms. No wire name changed: orders, answers, routing
  keys, fields, variables and attachment kinds are the same.
- Code layout: every `interface` and `type` lives in a declaration file
  (`src/types/<feature>/<name>.types.d.ts`, tests: `tests/support/types/<name>.types.d.ts`); zod schemas
  and constants that types derive from stay in their module (`src/shared/http/api.schemas.ts`,
  `src/modules/orders/order.schemas.ts`, `src/modules/auth/scopes.ts`); the unused `CAPABILITIES`
  list is gone. `npm run typecheck` also checks the declaration files without `skipLibCheck`.
  Nothing changes for callers.
- Deleting a file answers `204` once it is deleted here, even when the provider fails; a batch
  deletion answers `deleted` instead of `rejected` for such files. The content is removed by
  `PROVIDER_OBJECT_DELETION`.
- Where the database user may not create `pg_trgm`, the migration skips the trigram index of the
  names with a notice instead of failing, uses the extension where it already is, and `q`
  then matches the start of a name.

### Fixed

- `keys --event-keys` refuses a `--types` that names no type (`""` or `" , "`). `" , "` printed a
  trusted key with `types: []`, which may sign every message: look for that in
  `EVENT_TRUSTED_KEYS_FILE` and replace it with the types of its service.
- `keys --expires` takes only an ISO 8601 date, or a date and time with `Z` or an offset. An empty
  value issued a key that never expired, a time without an offset was read as the local time of
  the machine, and a day that does not exist, such as `2030-02-31`, was moved into the next month.
- A file that is `failed` because its provider gave up preparing it becomes `available`, with
  `file_available`, when the provider has prepared it since, as a video encoded again at Bunny
  Stream: a notice, a refresh or a synchronisation finds it. It stayed `failed` for good, so its
  content could not be read nor captioned. A file whose content was refused, or that expired, does
  not come back. The first synchronisation after the update recovers every such file at once, each
  with its `file_available`.
- A grant for `audio`, through the API or `issue_read_grant`, reads the lightest rendition with
  audio that the provider serves now. A provider can list a rendition it does not serve (Bunny
  Stream answering `404` or `502` for the `play_240p` of a video whose encoding was left
  broken), and the grant led to it although heavier ones worked. Each candidate is now read by one
  byte, the lightest first, for at most five seconds, with every provider module; a file with a
  single candidate is not read, and when none answers the lightest is given as before.
- A synchronisation of a library that did not change no longer writes every file again. The
  renditions and the data of the provider were compared as JSON text with what the database
  returned, whose `jsonb` keeps the keys of an object in another order, so every file looked
  changed: a second synchronisation of 300 Bunny Stream videos took 11.1 s and counted 300
  updates; it now takes 0.2 s, counts none and announces only `library_synchronised` (2 000
  videos: 0.8 s). The renditions a listing confirmed are kept fresh by one statement per page.
- Removing a file no longer reads every read grant: `access_grant` and `upload` have an index
  on `file_id` (migration `20261217120000_grant_and_upload_file_indexes`). With 100 000 grants a
  removal took 14 ms, and a synchronisation paid it for every file it removed; it takes 0.7 ms.
- The publisher no longer reconnects to the broker for a message the broker returns because no
  queue is bound to its routing key, which closed its connection and failed every publication in
  flight with it: a catalogue announced whole meant one reconnection per message.
- The transfers of the `s3`, `gcs` and `azure-blob` modules stop after
  `PROVIDER_IDLE_TIMEOUT_MS` without a byte, and their other calls after `PROVIDER_TIMEOUT_MS`:
  a stalled provider no longer holds a request, a connection and a job for ever.
- `JOB_MAX_RUNTIME_MS` bounds the whole run of every job, not only its provider calls: past it the
  queue counts a failed attempt and aborts the signal every provider call of the job listens to.
- `fired_at` of every fact is stamped by the database clock (`clock_timestamp()`), not by the
  clock of the replica that writes it.
- Text with a NUL character or broken UTF-16 (names, library names, metadata, labels, `q`, path
  segments, settings, form fields and file names) answered `500`; it is refused with `400`
  wherever it is.
- An order with such text failed the insert of the inbox before its handler ran and came back for
  ever, never answered nor dead-lettered: the inbox (`StorableInbox`) now keeps a copy with those
  characters as U+FFFD, and the order is answered once with `invalid_order` (or `invalid_attachment`).
  An invalid order whose `reference` is not valid is answered too, with at most 200 characters of it.
- A `HEAD` of a read grant ran the `GET`: it counted a use, so a link preview used up a grant of
  one use.
- Two deletions of one file that raced (two calls, overlapping batches, a call and a
  synchronisation) both answered `deleted` and published `file_deleted` twice; the second now
  answers `410` (`not_found` in a batch) and publishes nothing.
- Content that arrived through the service after its file was deleted stayed at the provider and
  was answered `200`; it is removed again and answered `410 file_deleted`.
- A cursor altered by hand reached the database and answered `500`; it answers `400`.
- `q` took `%` and `_` as wildcards; they match literally.
- Base64 attachment content that was not base64 was stored as whatever it decoded into, often
  nothing; it is refused (`400`, or `invalid_attachment` for an order).
- `If-None-Match` with entity tags was ignored on a write, which then replaced the attachment, and
  `If-Match: *` or a list of tags failed; both are evaluated as RFC 9110 says.
- Two registrations of the same library that raced answered `500` to the second; it answers
  `409 library_exists`.
- Libraries whose `external_id` had more than 100 characters could be registered but not reached
  (`414`), and the router answered bad addresses outside `application/problem+json`; segments of up
  to 255 encoded characters are reached and the router answers problems.
- A `uuid` filter repeated more than 20 times answered `400` in a deployment (the query parser
  limited lists to 20); up to 200 are taken, as the contract says.
- `page` and `limit` took `0x10` or `1e1`; they take decimal digits only.
- A `prefix` with `.`, `..` or empty parts was accepted and made the library unusable, or left its
  folder at a WebDAV server; it is refused with `400`.
- The `folder` and `media_type` filters of a list matched nothing when they could not apply
  (`courses/2026/`, `*/*`); they answer `400`.
- A JSON route took a body of another type and answered a misleading `400`; it answers `415`.
- `DELETE` of an attachment with a kind or key that is not valid answered `404`, `GET` `400`;
  both, and `PUT`, answer `400`.
- A service key remembered for a minute worked past its `expires_at`; it stops at it.
- The limit of requests ran before the credential was checked and counted callers by address: it
  now counts an identity by its subject, failed authentications and the routes without a
  credential by address, refuses an address past its failures before checking its credential, and
  answers `Retry-After`. `@nestjs/throttler` is no longer used.
- The contract lacked responses the API gives (`400` for a malformed `uuid`, `304`, `410` of an
  upload, `413`, `415`, `422`, `502`, `503`, content of any type of an attachment) and the
  `maxItems` of `POST /v1/files/batch/get` (500); it lists them now.
- The tests built the HTTP server differently from `main.api.ts` (no `qs`, no security headers);
  both use `HttpServer` now.
- The Bunny Stream TUS signature lives in `BunnyTusSignature`, and the Bunny simulator of the tests
  no longer echoes an error into its answer.

### Fixed

- Worker: a kind of work may have a maximum runtime (`maxRuntimeMsFor`); a run past it has its
  signal aborted, so work that can stop does, and counts as a failed attempt, so a stuck call never
  holds a slot for ever. Runners receive the signal. Queueing takes a delay measured by the database
  clock (`delayMs`). A kind with no runner fails instead of being reported as canceled.
- `created_at` and `updated_at` are stamped by the database clock: triggers set `created_at` on
  every insert and `updated_at` on every insert and update, for every table of the service (the
  tables of the bus library excepted), with `clock_timestamp()` so rows of one transaction keep
  their order. Prisma stamped them with the clock of the host that wrote, which drifts between
  replicas.

### Changed (breaking)

- File statuses: `pending` is renamed `pending_upload` (with `expires_at`), and `processing`,
  `failed` (with `failure_reason`: `provider_processing_failed`, `upload_rejected`) and
  `expired` are added. The list filter `status` takes the five values. `file_imported` carries
  `pending_upload`, `processing`, `available` or `failed`. Readers of the files and of
  `file_imported` must accept the new values.
- Read grants: `410 grant_revoked`, `grant_expired` and `grant_exhausted` become
  `410 grant_gone` with `reason` (`revoked`, `expired`, `exhausted`, `file_unavailable`);
  an unknown token answers `404 grant_not_found`. A failing provider answers `502
  provider_error` or `503 provider_unavailable` with `Retry-After`, never `404`.
- A file deleted within `RETENTION_DELETED_RECORD_DAYS` answers `410 file_deleted`.
- The default file list is read by cursor; `page` still reads by page.
- The deletion guard of the synchronisations applies to every one, asked for or scheduled, and an
  empty listing of a library with files removes nothing.
- A deployed subscriber refuses to start with `EVENT_SIGNATURE_CHECK=off` unless
  `EVENT_SIGNATURE_CHECK_OFF_ACCEPTED=true`. Before deploying, set up the signature check or the
  override.
- Orders act only with the scopes they need, on the libraries `ORDER_REQUESTER_LIBRARIES` gives
  their requester (every library while it is empty, with a warning). Invalid orders that name their
  request, requester and file are answered with `invalid_order`; an `issue_read_grant` for a file
  still arriving waits instead of answering `file_not_available`, which now means failed or expired.
- `UPLOAD_VERIFICATION_MAX_HOURS` and `RETENTION_DELETED_RECORD_DAYS` are read by the API too.

### Fixed

- The answers to `revoke_read_grant` are no longer kept and retried for ever when the requester
  has no queue for them: nobody waits for them, so they count as published and raise no
  `order_answer_undeliverable`. Rows written before keep their mark and have to be settled by hand.
- Read grants never redirect to an address without a signature and an expiry: Bunny libraries
  without `token_key` are streamed, and `signed_urls` depends on the credentials of each library.
  The use is counted once the answer is ready; streams are cut on disconnect, revocation and expiry.
  Expiry is set and judged by the database clock; revoking again keeps the first revocation.
- Synchronisations stamp every listed file with their task and remove a file not listed only once
  the provider confirms it is gone (`LIBRARY_SYNC_MAX_CONFIRMATIONS`); counters count each page
  once; two requests start one synchronisation; the scheduler finds due libraries by an index, once
  a minute across replicas.
- Answers to orders are never settled as facts nobody listens to; they are kept and retried, and
  raise `notification_generated` (`order_answer_undeliverable`) after
  `OUTBOX_ANSWER_ALERT_ATTEMPTS`. Whether an order was answered survives outbox retention.
- Transfers of content abort after `PROVIDER_IDLE_TIMEOUT_MS` without a byte, and every job's
  provider calls stop after `JOB_MAX_RUNTIME_MS`.
- A file is announced available only with its renditions, read before the transaction; a failure
  retries. Moves of status are conditional, so one fact is published. Provider failures are final.
- Attachment writes hold the row of their file locked from the condition to the saved sheet; a
  batch failing half way is undone at the provider.
- A new file is written before the provider reserves it, and a failed creation is undone; cleanup
  failures are logged. An upload through the service is claimed before streaming (`409
  upload_in_progress`) and handed back when the transfer fails; a refused body is destroyed.
- Batches keep the access of the requester and check its key again when they run
  (`requester_revoked`, `scope_missing`).
- Deletion marks follow one rule, `expires_at`, by the database clock.
- Provider notices are rate limited per library and address (`WEBHOOK_RATE_LIMIT_PER_MINUTE`) and
  refused ones are counted in `operations.notice_rejection` instead of audited one by one.
- The `-auto` rule of Bunny captions lives in the Bunny module (`origin` of a listed attachment).
- Worker: the result of a job is written only while its worker still holds the lease, in the
  same statement that checks it; a worker whose lease expired, or that handed its work back on
  shutdown, has its result and everything written with it discarded (`LeaseLostError`). Recovering
  an expired lease counts the lost run as an attempt, so a job that keeps stopping its worker fails
  at `WORKER_MAX_ATTEMPTS` instead of running for ever. A job that keeps waiting fails after six
  hours of waits (or `maxWaits` waits without a time given) with what it was waiting for. Skipped jobs
  release their dedupe key. Leases, retries and waits use the database clock. The pass no longer
  waits for every job in flight when a claim or a write fails, counts the queue at most once a
  minute for its log line, and stops at the end of the shutdown grace. New indexes for the claim
  (type, status, priority, available_at, id) and for retention (status, updated_at).
- The worker looks at the queue every second or so while work runs, not only when a process
  finishes: a long process (a medium being downloaded, a library being synchronised) no longer
  keeps other kinds of work from starting, and the periodic sweeps and the recovery of expired
  leases go on during long passes too. In production a stuck call left a worker
  idle with thousands of jobs waiting.
- `audio`, the lightest rendition with audio, picked the original of a Bunny Stream video, its
  heaviest rendition: renditions of unknown size went after it. Renditions derived from the original
  now come before it, by known size and then by the height of their picture, which each provider
  tells (`height`, also in the renditions of the API); the choice never reads the names of the
  renditions. A requester that needs only the sound downloads a fraction of the bytes.
- The captions of a Bunny video library that blocks direct access are read again, and so is
  the content of a video when the service reads it itself. Its pull zone refuses whoever comes
  without a `Referer`, and the service sent none. The read now names the pull zone itself as
  where it comes from.
- A fact nobody listens to no longer holds the outbox back. The broker returns such a message
  and the publisher tried it again every five seconds, for ever and ahead of the messages never
  sent, so with enough of them nothing else left the service. It now counts as published. An
  order whose receiver has no queue yet still waits in the outbox and is sent again every
  `OUTBOX_ORDER_RETRY_MS` (one minute).

### Added

- `GET /v1/grants/{uuid}` with `status` (`active`, `revoked`, `expired`, `exhausted`).
- Facts `file_failed` and `file_expired`; `library_synchronised.task.outcome`.
- Tasks: `outcome` (`clean`, `partial`, `withheld`), `failure_reason` (`library_removed`,
  `retries_exhausted`, `requester_revoked`, `scope_missing`), `started_at`, status `cancelled`.
- Attachments: `content_state` (`unknown`, `known`), also in `attachment_read`.
- Renditions kept per file for `RENDITIONS_CACHE_SECONDS`; open libraries kept per process for
  `LIBRARY_CACHE_SECONDS`; trigram index for the name search; one transaction per chunk.
- Migration `20261216100000_clear_statuses`: renames `pending`, adds the new values and columns,
  `operations.order_answer`, `operations.notice_rejection`, `operations.scheduled_run` and the
  `pg_trgm` extension in the schema `file_manager`. Nothing is dropped.
- `POST /v1/files/{uuid}/grants` takes `rendition: audio`, as the order `issue_read_grant` did, so
  that a caller asks for the lightest rendition with audio without knowing the provider; the
  answer gives the key of the rendition read.
- The order `read_attachment`: another service reads an attachment of a file, named by its key or
  by its language (same tag first, then the same primary subtag) and optionally by its origin, and
  gets `attachment_read` with the sheet of the attachment and its content as UTF-8 text, or
  `attachment_read_refused` (`attachment_not_found`, `attachment_too_large` over 1 MiB or
  `EVENT_MAX_BYTES`, `attachment_not_text`, `file_not_found`, `retries_exhausted`). A requester
  uses it to read, for instance, the caption a person wrote in a language. A migration adds the job type
  `READ_ATTACHMENT`. A requester that signs its orders needs `file-manager.read_attachment` among
  its `types` in `EVENT_TRUSTED_KEYS_FILE`.
- `LIBRARY_SYNC_INTERVAL_MINUTES` (`0`, off): the worker synchronises on its own, once per
  interval, every library whose provider lists its files, so that videos deleted or renamed and
  captions added or removed by hand at the provider reach the service; Bunny Stream sends no notice
  of a deletion. `LIBRARY_SYNC_MAX_DELETE_PERCENT` (`20`): a scheduled synchronisation that would
  remove more than that share of a library removes nothing, ends with `deletions_withheld` and
  raises `notification_generated` (`library_sync_deletions_withheld`).
- A synchronisation applies the name the provider gives a known file (`file_updated` with
  `name`), and, for providers whose listing tells every attachment (`bunny-stream`), brings the
  attachments of known files in line: new ones stored (`attachment_stored`), label and language
  updated, missing ones removed (`attachment_removed`).
- `GET /v1/libraries/{provider}/{external_id}/files` takes `uuid`, one or several (repeated or
  separated by commas, up to 200), and `q` also finds a file by its uuid or by its id at the
  provider, such as the video id of Bunny Stream.

- `GET /v1/openapi.json`, `/v1/openapi.yaml`, `/v1/asyncapi.json` and `/v1/asyncapi.yaml` serve the
  contracts of the service, the files kept in `docs/api`, to whoever has the scope `files:read`.
  The OpenAPI document comes with the address of the deployment as its server. The image now
  carries `docs/api`; `CONTRACTS_DIR` says where the documents are read from.
- `GET /v1/providers` (now a page in HAL) and `GET /v1/providers/{provider}` describe each
  provider module: its capabilities, the name of its block, the field that identifies a
  library and a file at the provider, the JSON Schema of the block a library of it is
  registered with, and its credentials. A client can register a library of any provider
  without knowing it beforehand.
- A file tells where it is at its provider, in the block of the provider:
  `bunny_stream.video_id`, `s3.key`, `gcs.object`, `azure_blob.blob`, `path` for Bunny
  Storage, WebDAV and the local disk.
- A video library registered from the Bunny account gets its webhook set at Bunny to the
  address of this service, and the service keeps the read-only key of the library to check the
  signature of each notice: a video becomes `available` the moment Bunny finishes it. `"webhook":
  false` leaves Bunny alone, and `PUT /v1/providers/bunny-stream/video-libraries/{id}/webhook` sets it later for
  a library already registered.
- `UPLOAD_VERIFICATION_INTERVAL_MS` (5 seconds): how often the worker looks for the content of a
  new file during its first two minutes.
- With `BUNNY_ACCOUNT_KEY`, the routes under `/v1/providers/bunny-stream/video-libraries` and
  `/v1/providers/bunny-storage/storage-zones` list the video libraries of a Bunny
  account, register one of them, or create a video library or a storage zone at Bunny and
  register it. Only these routes read the account key.
- `GET /v1/libraries/{provider}` lists the libraries of one provider. `GET /v1/libraries` lists
  those of every provider, by provider and then by `external_id`.
- `POST /v1/libraries/{provider}/{external_id}/files/upload` creates a file and takes its content in the same
  `multipart/form-data` request, with any provider: the content is streamed through the
  service, as with `PUT /v1/uploads/{token}`, and nothing has to be known beforehand, not even
  the size. The fields that describe the file come before `file`, the last field.
- `ORDER_RETRY_QUEUE` and `ORDER_DEAD_LETTER_QUEUE` name the two helper queues of the
  subscriber; unset, they stay `<ORDER_QUEUE>.retry` and `<ORDER_QUEUE>.dead`. The dead-letter
  queue can be one queue shared with other services.

### Changed

- **Breaking:** a library is named by its provider and by what identifies it there, as two
  pieces and no longer as `<provider>:<external_id>` in one: `/v1/libraries/{provider}/{external_id}`
  in the routes, `library: {provider, external_id}` in files and events, and
  `<provider>/<external id>` in the audit log and in the library lists of keys and tokens,
  where `<provider>` alone means every library of that provider. A library is registered with
  `POST /v1/libraries/{provider}`, whose body takes `name` and the block of the provider and no
  `provider`; `POST /v1/libraries` is gone. An `external_id` has no spaces or slashes.
- **Breaking:** the notices of a provider arrive at
  `/v1/providers/{provider}/webhooks/{external_id}`. A webhook set at Bunny with another address
  has to be set again with `PUT /v1/providers/bunny-stream/video-libraries/{id}/webhook`.
- The `key` that a library had in earlier builds of this version is gone, with its column and
  the `409` it answered when another library had it. A migration drops the column and keeps
  every library.
- **Breaking:** what is the provider's own travels in a block named after the provider and in
  the provider's words. A library carries `bunny_stream: {library_id, cdn_hostname…}`,
  `s3: {bucket, region…}`, `azure_blob: {container…}` and so on, in place of `external_id` and
  `settings`, in what it answers and in what it is registered and changed with. A file carries
  the block of its provider in place of `provider`.
- **Breaking:** a file no longer has `languages`: it was never the provider's nor the
  service's. The field is refused in a new file, a change, a form and the `language` filter of
  the list, and is gone from the events. The languages already written stay with each file as
  metadata, under `languages`.
- **Breaking:** `duration_seconds` of a file moves to `media.duration_seconds`, present only
  once the provider has told it, in the API and in the events.
- **Breaking:** the routes of the Bunny account move from `/v1/bunny/…` to
  `/v1/providers/bunny-stream/video-libraries…` and `/v1/providers/bunny-storage/storage-zones`:
  what only makes sense for one provider hangs from that provider. Their bodies take
  the block of the provider (`bunny_stream`, `bunny_storage`) in place of `settings`.
- A file without a notice of its provider is found available within seconds, not minutes. The
  check ran 15 seconds after the creation and then with waits that grew up to a quarter of an
  hour; in production a five-minute video was seen available 22 minutes after its upload. It
  now runs every 5 seconds for two minutes, every 15 seconds until a quarter of an hour, every
  minute until an hour and every five minutes after that.
- **Breaking:** a synchronisation announces each file it finds at the provider with the new
  fact `file_imported` (the sheet with its `status`, and the renditions and attachments when it
  is `available`), no longer with `file_created` and `file_available`. Whoever acts on new files
  was taking a whole catalogue for new. A file imported as `pending` still publishes
  `file_available` when its content is ready.
- `POST /v1/libraries/{provider}/{external_id}/files/upload` takes the fields of the form in any order, before
  or after `file`; those that come after it are applied once the content is in. Only
  `media_type` still has to come before the file.
- **Breaking:** every list answers HAL as @didactika/prisma-autoread writes it, `{ data,
  pagination, _links }`, instead of `{ items, next_cursor }`: the files, the libraries, the
  folders and the attachments of a file. Every list takes `page` and `limit`; the files of a
  library also take `cursor`, the `pagination.nextCursor` of the previous page, but not with
  `page`. `pagination` adds `total` and `totalPages`, and the links are absolute under
  `PUBLIC_BASE_URL`. Libraries, folders and attachments no longer come whole in one answer.
- The log of the calls to the storage providers is the table `operations.provider_call` (it
  was `operations.webservice_log`), with the columns `provider` and `operation` (they were
  one column, `webservice_name`, `<provider>.<operation>`) and the status type
  `ProviderCallStatus`. A migration renames them and keeps every row.

## [1.0.0] - 2026-12-12

First version.

### Added

- HTTP API v1: providers, libraries and their credentials, files one by one and in
  batches, folders, attachments, read grants, uploads through the service, provider
  notices, tasks, queue, metrics and health.
- Provider modules: local disk, S3 and compatibles, Google Cloud Storage, Azure Blob
  Storage, WebDAV, Bunny Storage and Bunny Stream, all passing one common test suite.
- Direct uploads to the provider with signed grants (TUS for Bunny Stream, signed `PUT`
  for object stores), and streamed uploads, never stored, for providers that cannot sign.
- Read grants that expire, count their uses and can be revoked, redirecting to an
  address the provider signs for a few minutes.
- Conditional attachments (`If-Match`, `If-None-Match`) and batches of attachments.
- Synchronisation on demand that adopts files created outside the service and never
  brings back deleted ones; refresh of a single file.
- Service keys kept as Argon2id fingerprints and rotated without restart; JWTs of a
  trusted issuer; scopes per action and per library; rate limits; audit of every refusal.
- Provider credentials encrypted with an external master key or read from a mounted
  secret directory.
- Facts written to an outbox in the same transaction as their change and published to
  RabbitMQ: library, file, attachment and synchronisation events, and
  `notification_generated` for failed jobs.
- Orders on the bus, so that a service can work with files without the API: a
  `subscriber` process takes `issue_read_grant` and `store_attachment` from `ORDER_QUEUE`
  through the inbox, and the worker answers each one once with `read_grant_issued` (its
  address sealed for the requester), `read_grant_refused`, `attachment_stored` (now with
  optional `request` and `requester`) or `attachment_refused`.
- PostgreSQL queue for notices, upload checks, synchronisations, batches, retention and
  orders.
- Docker image with a read-only root file system, Docker Compose and Kubernetes
  manifests, OpenAPI and AsyncAPI contracts checked by the tests.
