---
title: Architecture
summary: The processes of the service and what each one loads, the modules of the code, the provider core and its modules, the flows of an upload, a read and an order, the outbox and the queue, and the security controls.
order: 10
---

# Architecture

The file manager service is written in TypeScript with NestJS on Fastify, with Prisma over PostgreSQL and the messaging library `@resilientmq` over RabbitMQ. It keeps a record of every file at a storage provider and speaks to each provider through a module over a common core.

## Processes

The service is one image that runs as four processes, plus a migration image that prepares the database. Each process loads only the modules it uses and validates only the variables it reads.

![The processes of the service, the provider, the database, the broker and what each one talks to](./architecture-processes.svg)

| Process | Entry point | What it does | Talks to |
|---|---|---|---|
| `api` | `dist/main.api.js` | The HTTP API v1: libraries, files, folders, attachments, grants, uploads through the service, provider notices, tasks, queue, metrics, health. It never runs background work | The database; the providers |
| `worker` | `dist/main.worker.js` | Runs the jobs of the queue: notices, upload checks, synchronisations, batches, orders, retention. Several replicas can run together; each job is taken by one | The database; the providers |
| `publisher` | `dist/main.publisher.js` | Sends the events of the outbox to the broker | The database; the broker |
| `subscriber` | `dist/main.subscriber.js` | Takes the orders from the broker, validates them, stores them through the inbox and queues one job per order. It calls no provider | The broker; the database |

The same image also holds `keys` (`dist/main.keys.js`), a command that creates service keys or the keys of the messages, prints them and exits.

Every entry point names its runtime in `RUNTIME_NAME` before it loads the module tree, configures logging, and only then imports `app.module.ts`, which reads that name to decide which modules to load; the environment validator reads it to decide which variables to require.

| Runtime | Modules loaded | Groups of variables validated |
|---|---|---|
| `api` | `ApiModule` (the domain, `auth`, rate limits, the controllers), plus the extensions of `EXTENSION_MODULES` | Service, database, API, access, secrets, providers, events, message security |
| `worker` | `WorkerModule` (the domain, the queue, the runners) | Service, database, API, secrets, providers, events, message security, worker |
| `publisher` | `PublisherModule` (the outbox relay) | Service, database, events, broker |
| `subscriber` | `SubscriberModule` (the orders, events, queue) | Service, database, events, message security, broker, subscriber |
| `keys` | None | None |

## Modules

| Module | Responsibility |
|---|---|
| `auth` | The guard every route goes through: service keys (Argon2id, reloaded on change, remembered a minute) and JWTs; scopes; the libraries an identity may see |
| `audit` | Who did what, and every refusal, written in batches to `operations.audit_log` |
| `secrets` | AES-256-GCM encryption of provider credentials with an external master key; references to a mounted secret directory |
| `providers` | The provider core and the seven modules; `ProviderRegistry` hands out the modules turned on; `ProviderCallsService` limits, retries and logs every call |
| `libraries` | Registration, settings, credentials, synchronisation requests; `LibraryResolver` opens a library for a call, decrypting its credentials for that call only |
| `files` | Creation with upload grant, reads, changes, deletion, refresh, batches; `FileStateService` applies what a provider says, publishes the events and leaves deletion marks |
| `folders`, `attachments`, `grants`, `uploads`, `webhooks`, `tasks` | One feature each |
| `events` | `EventOutbox` writes events in the transaction of the change; the publisher sends them; `MessageSigner`, `MessageGuard`, `FieldSealer` and `MessageKeys` sign, check, seal and open messages |
| `orders` | The subscriber: validates `issue_read_grant` and `store_attachment`, stores them through the inbox and queues one job each; `OrderAnswers` writes the one answer of an order, with a `uuid` derived from the order; `OrderIdentity` is the identity an order acts as |
| `queue`, `worker` | The PostgreSQL job queue (`ProcessQueueService`, `BaseWorker`, `RoutedWorker`) and the runners of each job type; the runners of the orders live in `grants` and `attachments` |
| `operations` | Queue, metrics and health |
| `extensions` | API modules added by configuration, without touching the core |

## The provider core

![The base classes of the provider core and the seven modules](./architecture-provider-core.svg)

`StorageProvider` is the base of every module. It declares the name, title, capabilities, credentials and settings schema, and the operations; what a module does not implement falls to defaults that answer `501` with the missing capability, except `signedReadUrl`, whose default makes the service stream the content, and `renditions`, whose default is the original only.

`ObjectStoreProvider` turns five primitives on keys (`putObject`, `getObject`, `headObject`, `deleteObject`, `listKeys`) into files, attachments, deletion and listing, with one layout everywhere under the optional prefix of the library:

| Key | Holds |
|---|---|
| `files/<uuid>/content` | The content of a file created by the service |
| `files/<uuid>/attachments/<kind>/<key>` | Its attachments |
| `.file-manager/attachments/<fingerprint>/<kind>/<key>` | The attachments of a file adopted from the store |

Six modules extend `ObjectStoreProvider`: `local`, `s3`, `gcs`, `azure-blob`, `webdav`, `bunny-storage`. `bunny-stream` extends `StorageProvider` directly, because a video library is not a store of keys. `ProviderCallsService` wraps every call: at most `PROVIDER_MAX_CONCURRENCY` at once per module and process, retries of passing failures with growing waits up to `PROVIDER_MAX_ATTEMPTS`, a time limit on HTTP calls, and one row per attempt in `operations.webservice_log`, written in batches.

## Uploading a file

![The sequence of an upload: the client, the API, the database, the provider and the worker](./architecture-upload.svg)

The creation, the pending upload, the first `UPLOAD_VERIFICATION` job and `file_created` are written in one transaction, after the provider reserved the file and signed the grant. When the module cannot sign, the grant is `PUT /v1/uploads/{token}` of the service, whose token is kept as a SHA-256; the API passes the body on to the provider as a stream, through a counter that stops it at `PROXY_UPLOAD_MAX_BYTES`, then reads the state and makes the file available.

## Reading with a grant

![The sequence of a read with a grant: redirect when the module can sign, stream otherwise](./architecture-grant.svg)

The use is counted with one conditional `UPDATE` that checks revocation, expiry and remaining uses, so two readers racing for the last use cannot both win. The reason of a refusal is read afterwards, from the same row.

## Orders

![The sequence of an order from the ordering service to its answer](./architecture-orders.svg)

The subscriber stores every order through the inbox of the messaging library, keyed by its `message_id`, so a repeated delivery does nothing twice. Each order becomes one job, deduplicated by the `uuid` of the order, with priority 50 so it goes before other work. The answer is written with a `uuid` derived from the `uuid` of the order (a name-based version 5 uuid), so the outbox refuses a second answer and a job that runs again finds the first and stops. A `store_attachment` whose only fault is its attachment is answered by the subscriber itself.

The check of `store_attachment` and its write are one: `AttachmentReplacePolicy` turns `replace` into the conditions `If-None-Match: *` or `If-Match: <sha256>` of the API, and a write refused by its condition makes the runner check again, up to three times.

## Events

Every change writes its event to `resilientmq.outbox_events` inside its own transaction. The publisher claims pending rows with a lease and a fencing token, sends them to the topic exchange with the routing key `<EVENT_NAMESPACE>.<name>`, and records the metrics of the library. An event is published if and only if its change was saved. When `EVENT_SIGNING_KEY_FILE` is set, the process that writes the row signs it; the publisher sends the signature in its headers.

## Background work

The queue is `operations.process_queue`. A worker claims due jobs with `FOR UPDATE SKIP LOCKED` in a materialized common table expression, ordered by priority and due time, up to the share of `WORKER_CONCURRENCY` of each type. Each job is held under a lease the worker renews; a lease untouched for ten times `WORKER_POLL_MAX_MS`, at least five minutes, is taken back. A unique `dedupe_key` per type refuses the same work twice while it is unfinished. A job that fails or asks to be retried spends an attempt and comes back after a random wait of up to 2, 4, 8 … seconds, at most 15 minutes; the attempt that reaches `WORKER_MAX_ATTEMPTS` ends it `FAILED`, and `FileManagerWorker` then publishes `notification_generated`, closes its task and answers its order in the same transaction. Waiting (`notYet`) spends no attempt, up to 400 waits.

## Security

| Threat | Control |
|---|---|
| Stolen database | Provider credentials encrypted with a key outside it; tokens of grants and uploads kept as SHA-256; service keys as Argon2id |
| Leaked provider address | Read grants redirect to addresses signed for minutes; no event carries one; `grant.url` of `read_grant_issued` is sealed for its requester |
| Request forgery to internal hosts | `source_url` must be HTTPS to a public host, or one of an allow list |
| Forged notices | HMAC signature per library, compared in constant time; the state is read from the provider anyway |
| Forged orders | Ed25519 signatures checked against trusted keys, each allowed only its types |
| Brute force | Argon2id, rate limit per identity and address, refusals audited |
| Escalation | Scopes per action, libraries per identity; unknown libraries answer `404` |
| Paths | Settings and folders are validated; a key never leaves the directory of a local library |
| Container | Non-root, read-only root, no capabilities, `no-new-privileges`, seccomp `RuntimeDefault`, no service account token |

## What happens when a part fails

| Part | Effect |
|---|---|
| A provider | Calls retried; then `502 provider_error` in the API, or an attempt spent by a job |
| The broker | Events wait in the outbox; orders wait in the broker |
| The database | `/health/ready` answers `503`; processes that start try five times and stop |
| A worker | Its leases expire and other workers take its jobs |
| The API | Stateless; any replica answers |

A synchronisation removes, at its end, only the `available` files created before it that the provider did not list. A `pending` file is still arriving, so the provider not listing it says nothing about it, and it is kept (BR-5).
