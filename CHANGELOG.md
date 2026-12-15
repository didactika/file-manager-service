# Changelog

Every change that matters to whoever deploys or calls the service. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- A video library registered from the Bunny account gets its webhook set at Bunny to the
  address of this service, and the service keeps the read-only key of the library to check the
  signature of each notice: a video becomes `available` the moment Bunny finishes it. `"webhook":
  false` leaves Bunny alone, and `PUT /v1/bunny/video-libraries/{id}/webhook` sets it later for
  a library already registered.
- `UPLOAD_VERIFICATION_INTERVAL_MS` (5 seconds): how often the worker looks for the content of a
  new file during its first two minutes.
- With `BUNNY_ACCOUNT_KEY`, the routes under `/v1/bunny` list the video libraries of a Bunny
  account, register one of them, or create a video library or a storage zone at Bunny and
  register it, each with its own key. Only these routes read the account key.
- `POST /v1/libraries/{library}/files/upload` creates a file and takes its content in the same
  `multipart/form-data` request, with any provider: the content is streamed through the
  service, as with `PUT /v1/uploads/{token}`, and nothing has to be known beforehand, not even
  the size. The fields that describe the file come before `file`, the last field.
- `ORDER_RETRY_QUEUE` and `ORDER_DEAD_LETTER_QUEUE` name the two helper queues of the
  subscriber; unset, they stay `<ORDER_QUEUE>.retry` and `<ORDER_QUEUE>.dead`. The dead-letter
  queue can be one queue shared with other services.

### Changed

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
- `POST /v1/libraries/{library}/files/upload` takes the fields of the form in any order, before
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

### Fixed

- A fact nobody listens to no longer holds the outbox back. The broker returns such a message
  and the publisher tried it again every five seconds, for ever and ahead of the messages never
  sent, so with enough of them nothing else left the service. It now counts as published. An
  order whose receiver has no queue yet still waits in the outbox and is sent again every
  `OUTBOX_ORDER_RETRY_MS` (one minute).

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
