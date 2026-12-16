---
title: How it works
summary: The life of a file from its creation to its deletion, every state, the processes and jobs that move it, the events it publishes, and what happens on failures and restarts.
order: 10
---

This page follows one file from the moment it is asked for until it is deleted, from the point of view of the service: the processes that act, the jobs they queue, the events they publish and what happens when something fails. [Files and their life](page:concepts/files-and-their-life) goes deeper into the states and events of a file; [Tasks and jobs](page:concepts/tasks-and-jobs) into the background work.

## The path of a file

```text
client ──(1) POST /v1/libraries/{provider}/{external_id}/files ──► api ──► provider: reserve, sign
       ◄─(2) file (pending) + upload grant ─────── api      file_created, UPLOAD_VERIFICATION queued
client ══(3) content ═════════════════════════════► provider   (or PUT /v1/uploads/{token} ──► api ══► provider)
                                   api ◄─(4) signed notice ── provider   ──► PROVIDER_NOTIFICATION queued
                                worker ──(5) state of the file ──► provider
                                worker ──(6) file available ──► outbox ──► publisher ──► file_available
other system ──(7) GET /v1/content/{token} ──► api ──302──► provider (or 200, streamed)
```

### 1. Creation

A client with `files:write` sends `POST /v1/libraries/{provider}/{external_id}/files` with the name and media type of the file, and optionally its size, folder and metadata. The `api`:

1. opens the library: reads its row, picks its provider module and decrypts its credentials, which the process keeps for `LIBRARY_CACHE_SECONDS` while the library does not change;
2. in one database transaction, creates the folder if it is new, writes the file as `pending_upload` with its `expires_at`, under a placeholder of where the provider will keep it, and queues an `UPLOAD_VERIFICATION` job due in `UPLOAD_VERIFICATION_INTERVAL_MS` (5 seconds), which also removes the row if nothing finishes it;
3. asks the provider to *reserve* the file: an object store computes the key `files/<uuid>/content` under the prefix of the library; Bunny Stream creates an empty video;
4. prepares the upload grant: a signed address of the provider when the module has `direct_upload`, or an address of the service, `PUT /v1/uploads/{token}`, when it has not;
5. in one database transaction, writes where the provider keeps the file, writes the pending upload, removes any old deletion mark of the same provider reference and writes `file_created` to the outbox; when the provider failed, removes what it reserved and the row instead;
6. answers `201` with the file and the upload grant.

With `source_url` instead, the provider is asked to fetch the content itself from that address, and the answer carries no upload grant. Only Bunny Stream can do it.

### 2. The content

The client sends the content as the grant says, before it expires:

| Grant | Where the content goes | Who learns that it arrived |
|---|---|---|
| `put` to a signed address of S3, Google Cloud Storage or Azure | Straight to the store | The `UPLOAD_VERIFICATION` job |
| `tus` to Bunny Stream | Straight to Bunny, resumable after a cut | A signed notice of Bunny, or the `UPLOAD_VERIFICATION` job |
| `put` to `/v1/uploads/{token}` of the service (local disk, WebDAV, Bunny Storage) | Through the `api`, passed on to the provider as it arrives, never stored | The `api` itself, at the end of the upload |

### 3. Available

When the content is at the provider and complete, the file becomes `available`. Whoever learns it, the `api` after an upload through the service or the `worker` after a notice or a check, reads the state of the file from the provider, writes the new state and writes `file_available` to the outbox in one transaction. The event carries the sheet of the file, a summary of its renditions and its attachments. A provider notice is only a hint: the state is always read from the provider before anything is published.

The `UPLOAD_VERIFICATION` job checks the provider with random waits that grow from up to 2 seconds to up to 15 minutes. When the content arrived and the provider still prepares it, the file becomes `processing`. When `expires_at` passes (`UPLOAD_VERIFICATION_MAX_HOURS`, 48 hours) without the content, the job removes what the provider reserved, the file becomes `expired` and `file_expired` is published. Bunny Stream encodes every video; a video it fails to encode makes the file `failed`, publishes `file_failed`, and nothing tries it again.

### 4. Reading

A client with `grants:create` asks for a read grant of the file, or a service sends the order `issue_read_grant`. Each use of the grant address goes to the `api`, which counts the use in one statement that also checks expiry, revocation and remaining uses, and then:

- redirects (`302`) to an address the provider signed for `READ_URL_SECONDS` (five minutes by default), when the module can sign;
- or streams the content from the provider, when it cannot.

### 5. Changes

`PATCH /v1/files/{uuid}` changes the name, folder or metadata, and publishes `file_updated` with only the fields that changed; nothing is published when nothing changed. Attachments are written and removed with their own routes and publish `attachment_stored` and `attachment_removed`.

### 6. Deletion

`DELETE /v1/files/{uuid}` deletes the content and the attachments at the provider, then, in one transaction, deletes the record with its attachments, uploads and grants, leaves a *deletion mark* so that a late notice or a synchronisation does not bring the file back, and publishes `file_deleted`.

## States

| State | Meaning |
|---|---|
| `pending_upload` | The record exists; the content has not arrived at the provider; it is waited for until `expires_at` |
| `processing` | The content arrived and the provider is preparing it |
| `available` | The content is at the provider and can be read |
| `failed` | The provider refused the content or gave up preparing it; `failure_reason` says which |
| `expired` | The content did not arrive before `expires_at` |

A file has no state for "deleted": a deleted file has no record, only its mark. A `pending_upload` file whose content never arrives becomes `expired`; its record stays, so that whoever created it can tell what happened.

## Processes and what they do

| Process | Role in the life of a file |
|---|---|
| `api` | Creates files, signs upload grants, receives uploads through the service and provider notices, answers reads and grants, writes changes and deletions. It never runs background work |
| `worker` | Runs the jobs: upload checks, notices, synchronisations, large batches, the orders taken from the bus and retention. The only process besides the `api` that calls the providers |
| `publisher` | Reads the outbox and sends each event to RabbitMQ. It knows nothing of the providers |
| `subscriber` | Reads the orders from RabbitMQ, validates them, stores them through the inbox and queues one job each. It calls no provider |

## Jobs

| Job | Queued by | What it does |
|---|---|---|
| `UPLOAD_VERIFICATION` | Every creation of a file | Reads the state of the file at the provider until the content arrives, the file is deleted, or `UPLOAD_VERIFICATION_MAX_HOURS` pass |
| `PROVIDER_NOTIFICATION` | A signed notice of a provider | Reads the state of the file the notice names and applies it |
| `LIBRARY_SYNC` | `POST /v1/libraries/{provider}/{external_id}/sync` | Starts a synchronisation and queues its first page |
| `LIBRARY_SYNC_PAGE` | `LIBRARY_SYNC`, and each page for the next | Adopts, updates and at the end removes files, one page of the provider at a time |
| `BATCH_UPDATE`, `BATCH_DELETE` | A batch of more than 100 files | Changes or deletes the files in chunks of 100, moving the counters of the task |
| `ISSUE_READ_GRANT` | The order `issue_read_grant` | Issues the grant and publishes the answer |
| `REVOKE_READ_GRANT` | The order `revoke_read_grant` | Revokes the requester's grants it names and publishes the answer |
| `PROVIDER_ORPHAN_CLEANUP` | A provider reserved a new file | Removes what was reserved if the file is not finished within ten minutes; cancelled when it is |
| `PROVIDER_OBJECT_DELETION` | A file was deleted | Removes its content at the provider when the call could not; cancelled when it did |
| `STORE_ATTACHMENT` | The order `store_attachment` | Stores the attachment as `replace` says and publishes the answer |
| `RETENTION_CLEANUP` | The worker, once per `RETENTION_INTERVAL_MS` | Deletes one kind of old record |

The same job, such as the check of one file or the notice of one video, is never queued twice while one is unfinished. [Tasks and jobs](page:concepts/tasks-and-jobs) gives the concurrency, the priorities and the retries.

## Events

| Event | When |
|---|---|
| `library_registered`, `library_updated`, `library_removed` | A library is registered, renamed or removed |
| `file_created` | A file exists; its content has not arrived |
| `file_available` | Its content is at the provider and can be read |
| `file_updated` | Its name, folder, metadata, size or duration changed; only what changed |
| `file_deleted` | It was deleted, through the API or because the provider no longer has it |
| `attachment_stored`, `attachment_removed` | An attachment was stored or replaced, or removed |
| `library_synchronised` | A synchronisation finished |
| `read_grant_issued`, `read_grant_refused`, `attachment_refused` | The answers to the orders; `attachment_stored` also answers `store_attachment` |
| `notification_generated` | A background job ended `FAILED` |

Every event is written to the outbox in the same transaction as its change, so an event exists if and only if its change was saved. With `EVENTS_ENABLED=false` nothing is written, and the service works through its API alone.

## Failures and restarts

| What fails | What happens |
|---|---|
| A call to a provider fails with a passing error (timeout, connection refused, `408`, `425`, `429`, `5xx`) | The call is tried again up to `PROVIDER_MAX_ATTEMPTS` times (4) with growing waits; a write of content is never tried again. If every attempt fails, the API answers `503 provider_unavailable` with `Retry-After` and a job spends an attempt |
| A provider refuses a call for good (another `4xx`) | The API answers `502 provider_error` at once; a job spends an attempt |
| The content never arrives | The file becomes `expired` after `UPLOAD_VERIFICATION_MAX_HOURS`, and `file_expired` is published |
| A transfer of content stalls | It is aborted after `PROVIDER_IDLE_TIMEOUT_MS` without a byte; a job's provider calls stop after `JOB_MAX_RUNTIME_MS` |
| A provider notice is forged or repeated | A forged one answers `401 invalid_signature` and is audited; a repeated one finds its job already queued and adds nothing. Either way, the state is read from the provider before anything is published |
| A job runs out of attempts | It ends `FAILED`, `notification_generated` is published in the same transaction, its task closes `failed`, and an order gets its answer with `retries_exhausted` |
| A worker dies | Its jobs stay reserved until their *lease* (the reservation, five minutes with the default settings) expires; another worker then takes them, and the lost run counts as an attempt, so a job that keeps stopping its worker fails at `WORKER_MAX_ATTEMPTS`. A late result of the dead worker is discarded: only the worker that holds the lease can write it |
| A job keeps waiting | Every wait is counted from the first one; after six hours of waits the job fails and says what it was waiting for |
| A worker is stopped | It gives the jobs in flight ten seconds to finish and hands the rest back to the queue |
| The message bus is down | Events wait in the outbox; orders wait in the broker. Nothing is lost |
| The API restarts | Files, uploads and grants are in the database. An upload through the service that was cut must be sent again with the same address while it has not expired |
| The database is unreachable at start | Each process tries five times, waiting 0.5, 1, 2 and 4 seconds, then stops |

## What the service keeps

The service keeps the record of each file, never its content. The content of attachments is also at the provider; the service keeps only their sheets and fingerprints. Tokens of uploads and grants are kept as SHA-256 fingerprints, provider credentials encrypted or as references, and service keys as Argon2id fingerprints. [Operations](page:guides/operations) lists what is deleted and when.
