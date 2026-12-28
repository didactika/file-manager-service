---
id: DES
status: draft
origin: code
sourceOfTruth: code
---

# Design

## Architecture

The file manager service is a NestJS application on Fastify, written in TypeScript, with Prisma over PostgreSQL and the messaging library `@resilientmq` over RabbitMQ. It keeps a record of every file at a storage provider and speaks to each provider through a module over a common core. It never keeps the content of a file.

One image runs as four processes. Each entry point names its runtime in `RUNTIME_NAME` before it loads `app.module.ts`, which loads only the modules of that runtime; the environment is validated only for the variables that runtime reads.

| Process | Entry point | What it does | Talks to |
| --- | --- | --- | --- |
| `api` | `src/main.api.ts` | The HTTP API v1: libraries, files, folders, attachments, grants, uploads through the service, provider notices, tasks, queue, metrics and health. It runs no background work. | The database; the providers |
| `worker` | `src/main.worker.ts` | Runs the jobs of the queue: notices, upload checks, synchronisations, batches, orders, removals at the providers and retention. Several replicas can run; each job is taken by one. | The database; the providers |
| `publisher` | `src/main.publisher.ts` | Sends the events of the outbox to the broker. | The database; the broker |
| `subscriber` | `src/main.subscriber.ts` | Takes the orders from the broker, checks them, stores them through the inbox and queues one job per order. It calls no provider. | The broker; the database |

The same image holds `keys` (`src/main.keys.ts`), a command that creates service keys or message keys, prints them and exits. A second image, `migrate`, applies the database migrations before a new version starts.

The code is organised by feature, one folder per module under `src/modules/`:

- **Access**: `auth` (service keys checked with Argon2id, tokens, scopes, the libraries an identity may see) and `audit` (who did what and every refusal).
- **Domain**: `libraries`, `files`, `folders`, `attachments`, `grants`, `uploads`, `webhooks` and `tasks`, one feature each. `FileStateService` is the one place that changes the state of a file.
- **Providers**: the core (`StorageProvider`, `ObjectStoreProvider`, `ProviderRegistry`, `ProviderCallsService`) and seven modules: `local`, `s3`, `gcs`, `azure-blob`, `webdav`, `bunny-storage` and `bunny-stream`.
- **Messages**: `events` (the outbox, the publisher, signatures and sealed fields) and `orders` (the subscriber and the one answer of each order).
- **Background work**: `queue` (the PostgreSQL job queue) and `worker` (the runners of each job type).
- **Operations**: `operations` (queue, metrics and health), `secrets` (encryption of credentials) and `extensions` (API modules added by configuration).

Every `interface` and `type` lives in a declaration file `src/types/<feature>/<name>.types.d.ts` (tests: `tests/support/types/`); runtime values such as zod schemas and constants stay in their module, and the types refer to them with `import type`.

Three choices shape the design. First, **every change writes its event in its own transaction**, through the outbox, so an event is published if and only if its change was saved, and a broker that is down delays events without losing them. Second, **background work lives in a table of the same database**, claimed with `FOR UPDATE SKIP LOCKED`, so a job is queued in the transaction of the change that needs it and no other store is required. Third, **the provider is the source of truth for content**: the service keeps records and reads the state from the provider whenever a notice, an upload or a synchronisation says something changed.

## Design classes

![Design classes](./class-diagram.svg)

### Domain services

![Design classes: domain services](./class-diagram-domain.svg)

### Providers

![Design classes: providers](./class-diagram-providers.svg)

### Orders

![Design classes: orders](./class-diagram-orders.svg)

### Jobs and events

![Design classes: jobs and events](./class-diagram-work.svg)

`StorageProvider` is the base of every module. What a module does not implement falls to defaults that answer `501 not_supported`, except the read address, whose default makes the service stream the content, and the renditions, whose default is the original only. `ObjectStoreProvider` turns five operations on keys into files, attachments, deletion and listing, with one layout under the optional prefix of the library:

| Key | Holds |
| --- | --- |
| `files/<uuid>/content` | The content of a file created by the service |
| `files/<uuid>/attachments/<kind>/<key>` | Its attachments |
| `.file-manager/attachments/<fingerprint>/<kind>/<key>` | The attachments of a file adopted from the store |

`ProviderCallsService` wraps every call to a provider: at most `PROVIDER_MAX_CONCURRENCY` at once per module and process, retries of passing failures with growing waits up to `PROVIDER_MAX_ATTEMPTS`, a time limit on HTTP calls, and one row per attempt in `operations.provider_call`.

## Components

![Components](./components/components.svg)

The service depends on three systems it does not own: the storage providers, a PostgreSQL database and a RabbitMQ broker. The broker is needed only when events are turned on (`EVENTS_ENABLED`).

## Deployment

![Deployment](./deployment/deployment.svg)

The repository ships two ways to run the service, with the same image and the same variables:

| What | Compose (`etc/compose/docker-compose.yaml`) | Kubernetes (`etc/kubernetes/`) |
| --- | --- | --- |
| `api` | One container, port 3000 | A deployment of 2 replicas, a service on port 80, readiness `/health/ready` and liveness `/health/live`, and a disruption budget that keeps at least one |
| `worker` | One container | A deployment of 1 replica |
| `publisher` and `subscriber` | One container each, in the `events` profile | A deployment of 1 replica each |
| Migrations | The `migrate` container, which the others wait for | The `migrate` job, retried up to 3 times |
| Database | `postgres:17-alpine` with a volume | An external PostgreSQL, named by `DATABASE_URL` |
| Broker | `rabbitmq:4-alpine` with a volume, in the `events` profile | An external RabbitMQ, named by `RABBITMQ_URL` |
| Secrets | `./secrets` mounted read-only at `/run/secrets/file-manager` | A secret mounted read-only at `/run/secrets/file-manager` |
| Files of a `local` library | The `local-files` volume at `/data` | An empty directory at `/data` |
| Hardening | Read-only root, no capabilities, `no-new-privileges` | Non-root user, read-only root, no capabilities, no service account token, and network policies that let only the `api` receive traffic |

## Data model

![Data model](./data-model/data-model.svg)

![Data model: what hangs from a file](./data-model/data-model-files.svg)

The database has three schemas. Only `_prisma_migrations` lives in `public`. Times are stored with millisecond precision and a time zone; every identifier that leaves the database is a `uuid`.

`file_manager` holds the libraries, the files and what belongs to them:

| Table | Keeps | Kept |
| --- | --- | --- |
| `library` | Each library: its provider and external id (unique together), name and settings | Until removed |
| `library_credential` | One row per credential: its name, `value` (encrypted with AES-256-GCM) or `reference`, the last four characters of a long value and when it was set | Until the library is removed; a credential is replaced, never removed alone |
| `file` | The record of each file: `uuid`, folder, name, media type, size, duration, status (`pending_upload`, `processing`, `available`, `failed`, `expired`), fingerprint, the reference at the provider (unique within the library), metadata and when a synchronisation last saw it | Until deleted |
| `folder` | Folders, by path (unique within the library) | Until deleted |
| `attachment` | The sheet of each attachment: kind and key (unique within the file), label, language, origin, fingerprint, media type, size and the reference at the provider | Until deleted, or with its file |
| `upload` | Pending uploads: protocol, the SHA-256 of the token of an upload through the service, and expiry | Until the upload ends, or until retention finds it expired |
| `access_grant` | Read grants: `uuid`, rendition, the SHA-256 of the token, expiry, uses allowed and made, revocation and who created it | `RETENTION_GRANT_DAYS` after its revocation or expiry |
| `task` | Long work: `uuid`, kind, status, library, counters, result and who asked | `RETENTION_TASK_DAYS` after it ends |

Removing a library removes its credentials, files and folders, and, through its files, their attachments, uploads and grants.

`operations` holds the work of the service:

| Table | Keeps | Kept |
| --- | --- | --- |
| `process_queue` | The jobs: type, status, details, priority, attempts, a unique `dedupe_key`, when it is due, the lease and the last error | `RETENTION_FINISHED_JOB_DAYS` when completed, canceled or skipped; `RETENTION_FAILED_JOB_DAYS` when failed |
| `provider_call` | One row per attempt of every call to a provider, with the library, the subject, the attempt, the duration and the failure | `RETENTION_PROVIDER_CALL_DAYS` |
| `audit_log` | Who did what and every refusal: subject, action, target, the `uuid` of the target and the result | `RETENTION_AUDIT_DAYS` |
| `deleted_record` | The marks of deleted files: the library and the provider reference | `RETENTION_DELETED_RECORD_DAYS` |

`resilientmq` holds the tables of the messaging library, each row with the `EVENT_NAMESPACE` of the service:

| Table | Keeps | Kept |
| --- | --- | --- |
| `outbox_events` | Every event written, its routing key, body and publishing state, and the lease of the publisher | `RETENTION_MESSAGE_DAYS` once published |
| `inbox_events` | Every order received, by its message id | `RETENTION_MESSAGE_DAYS` once handled |
| `metric_events` | Metrics of the publisher and the subscriber, when `RESILIENTMQ_METRICS_ENABLED` is on | `RETENTION_METRIC_DAYS` |

## Use-case realizations

| ID | Use case | Sequence |
| --- | --- | --- |
| UC-001 | [Register and maintain a library](./use-cases/registerLibrary/README.md) | [sequence](./use-cases/registerLibrary/sequence.svg) |
| UC-002 | [Upload a file](./use-cases/uploadFile/README.md) | [sequence](./use-cases/uploadFile/sequence.svg) |
| UC-003 | [Find files](./use-cases/openFiles/README.md) | [sequence](./use-cases/openFiles/sequence.svg) |
| UC-004 | [Share a file with a read grant](./use-cases/shareFile/README.md) | [sequence](./use-cases/shareFile/sequence.svg) |
| UC-005 | [Read a file with a grant](./use-cases/readSharedFile/README.md) | [sequence](./use-cases/readSharedFile/sequence.svg) |
| UC-006 | [Keep attachments of a file](./use-cases/keepAttachments/README.md) | [sequence](./use-cases/keepAttachments/sequence.svg) |
| UC-007 | [Synchronise a library](./use-cases/synchroniseLibrary/README.md) | [sequence](./use-cases/synchroniseLibrary/sequence.svg) |
| UC-008 | [Receive a provider notice](./use-cases/receiveProviderNotice/README.md) | [sequence](./use-cases/receiveProviderNotice/sequence.svg) |
| UC-009 | [Operate the service](./use-cases/operateService/README.md) | [sequence](./use-cases/operateService/sequence.svg) |
| UC-010 | [Order a read grant through the bus](./use-cases/orderReadGrant/README.md) | [sequence](./use-cases/orderReadGrant/sequence.svg) |
| UC-011 | [Order an attachment through the bus](./use-cases/orderAttachment/README.md) | [sequence](./use-cases/orderAttachment/sequence.svg) |
| UC-012 | [Read a file](./use-cases/openFile/README.md) | [sequence](./use-cases/openFile/sequence.svg) |
| UC-013 | [Change a file](./use-cases/editFile/README.md) | [sequence](./use-cases/editFile/sequence.svg) |
| UC-014 | [Refresh a file from its provider](./use-cases/refreshFile/README.md) | [sequence](./use-cases/refreshFile/sequence.svg) |
| UC-015 | [Delete files](./use-cases/deleteFile/README.md) | [sequence](./use-cases/deleteFile/sequence.svg) |
| UC-016 | [List the folders](./use-cases/openFolders/README.md) | [sequence](./use-cases/openFolders/sequence.svg) |
| UC-017 | [Create a folder](./use-cases/createFolder/README.md) | [sequence](./use-cases/createFolder/sequence.svg) |
| UC-018 | [Delete a folder](./use-cases/deleteFolder/README.md) | [sequence](./use-cases/deleteFolder/sequence.svg) |
| UC-019 | [Order the content of an attachment through the bus](./use-cases/orderAttachmentContent/README.md) | [sequence](./use-cases/orderAttachmentContent/sequence.svg) |
| UC-020 | [Order the revocation of read grants through the bus](./use-cases/orderGrantRevocation/README.md) | [sequence](./use-cases/orderGrantRevocation/sequence.svg) |
| UC-021 | [Create keys](./use-cases/createKeys/README.md) | [sequence](./use-cases/createKeys/sequence.svg) |
