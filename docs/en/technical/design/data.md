---
title: Data
summary: The database of the service, its three schemas, every table, what each one keeps and for how long, and the rules the data follows.
order: 20
---

# Data

The service uses one PostgreSQL database with three schemas: `file_manager` for libraries, files and what belongs to them, `operations` for the work of the service, and `resilientmq` for the messages. Only `_prisma_migrations`, the record of the migrations applied, lives in `public`. The migration image applies the migrations with Prisma before a new version starts. The service never keeps the content of a file or of an attachment.

## `file_manager`

![The tables of the file_manager schema and how they relate](./data-model.svg)

| Table | Keeps | Kept |
|---|---|---|
| `library` | Each library: provider, external id (unique together), name, settings | Until removed |
| `library_credential` | One row per credential of a library: its name, `source` (`value` or `reference`), the encrypted value or the reference, the last four characters of a long value, when it was set | Until the library is removed; a credential is replaced, never removed alone |
| `file` | The record of each file: `uuid`, folder, name, media type, size, duration, languages, status (`pending`, `available`), fingerprint, the reference at the provider (unique within the library), what the module shows, metadata, when a synchronisation last saw it | Until deleted |
| `folder` | Folders created explicitly or by a file put in them, by path (unique within the library) | Until deleted |
| `attachment` | The sheet of each attachment: kind and key (unique within the file), label, language, origin, fingerprint, media type, size, the reference at the provider | Until deleted, or with its file |
| `upload` | Pending uploads: protocol, the SHA-256 of the token of an upload through the service, expiry | Until the upload through the service ends, or until retention finds it expired |
| `access_grant` | Read grants: `uuid`, rendition, the SHA-256 of the token (unique), expiry, uses allowed and made, revocation, who created it | `RETENTION_GRANT_DAYS` after its revocation or expiry |
| `task` | Long work: `uuid`, kind, status, library, counters, result, who asked | `RETENTION_TASK_DAYS` after it ends |

Removing a library removes its credentials, files, folders and, through its files, their attachments, uploads and grants, by cascade. Deleting a file removes its attachments, uploads and grants the same way.

## `operations`

| Table | Keeps | Kept |
|---|---|---|
| `process_queue` | The jobs: type, status, details, priority, attempts, a unique `dedupe_key`, when it is due, the lease and the last error | `RETENTION_FINISHED_JOB_DAYS` (completed, canceled, skipped) or `RETENTION_FAILED_JOB_DAYS` (failed, missing information), from the last change |
| `webservice_log` | One row per attempt of every call to a provider: `<module>.<operation>`, status, and details with the library, the subject, the attempt, the duration and the failure | `RETENTION_PROVIDER_CALL_DAYS` |
| `audit_log` | Who did what and every refusal: subject, action, target, the `uuid` of the target, result | `RETENTION_AUDIT_DAYS` |
| `deleted_record` | The marks of deleted files: the library and the provider reference, when it was deleted | `RETENTION_DELETED_RECORD_DAYS`, from the deletion |

## `resilientmq`

The tables of the messaging library, with the `EVENT_NAMESPACE` of the service on each row.

| Table | Keeps | Kept |
|---|---|---|
| `outbox_events` | Every event written, with its type, routing key, properties, body and publishing state; the claim, lease and fencing token of the publisher | `RETENTION_MESSAGE_DAYS` after it was written, once published |
| `inbox_events` | Every order the subscriber received, by its message id | `RETENTION_MESSAGE_DAYS` after it was received, once handled |
| `metric_events` | Metrics of the publisher and the subscriber, when `RESILIENTMQ_METRICS_ENABLED` is on | `RETENTION_METRIC_DAYS` |

## Rules the data follows

- Nothing is copied between tables: a log line names its object by `uuid`, and the object is read from its own table when needed.
- No internal identifier leaves the database; every identifier the API and the events show is a `uuid`.
- Credentials are never stored in clear; tokens of grants and uploads are stored only as SHA-256; service keys are not in the database at all, but in the keys file, as Argon2id fingerprints.
- Times are stored with millisecond precision and a time zone.
- Migrations only add; they do not drop data.
