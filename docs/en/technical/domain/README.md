---
id: DOM
status: draft
origin: code
sourceOfTruth: code
---

# Domain model

## Purpose

Applications that keep videos, audios and documents end up tied to one storage provider: its software library spreads through their code, its credentials end up in several places and the content passes through their own servers. The file manager service puts one API in front of every provider: it keeps a record of each file, hands out permissions to send the content straight to the provider and to read it for a while, keeps the credentials of the providers to itself and publishes every change as an event. This model names the concepts behind that record.

## Hierarchy of entities

The vertical position of an entity expresses its importance to the project objective. It is not UML inheritance or composition.

| Level | Meaning | Entities | Why they are here |
| --- | --- | --- | --- |
| 1 | Core: the project cannot exist without them | File | The service exists to keep the record of a file whose content lives at a provider. |
| 2 | Structural: depend directly on the core | Library, ProviderModule, Attachment, ReadGrant | A file lives in a library of a provider, reached through a module; it carries small files and is read through grants. |
| 3 | Detail: qualify or specialise level 2 | LibraryCredential, Folder, Upload, Rendition, Order, Event | They describe how a library is opened, how files are grouped and arrive, which versions can be read, what other services ask for and what the service tells. |
| 4 | Support: catalogues, audit, configuration | Task, Job, DeletionMark, AuditEntry | They carry long work, remember deletions and record who did what, without changing what a file is. |

## Diagrams

![Domain model](./domain-model.svg)

![Domain model: orders, work and records](./domain-model-work.svg)

![Simplified domain model](./domain-model-simple.svg)

## Entity dictionary

| Entity | Level | Definition | Key attributes | Omitted attributes and why |
| --- | --- | --- | --- | --- |
| File | 1 | A video, an audio or a document of a library. Its content is only at the provider; the service keeps its record. | `uuid`, `name`, `folder`, `media_type`, `size_bytes`, `duration_seconds`, `status` (`pending_upload`, `processing`, `available`, `failed`, `expired`), `sha256`, `provider_ref`, `metadata` | `provider_data`, `synced_at` and the times are in the [data model](../design/data-model/data-model.svg). |
| Library | 2 | A container of files at a provider: a bucket, a container, a video library, a folder of a disk. Known outside by its provider and by what identifies it there, which never change. | `provider`, `external_id` (what identifies it at the provider, shown in the block of the provider under the provider's own word, such as `bucket`), `name`, `settings` | Its internal id never leaves the database. |
| ProviderModule | 2 | The code that speaks to one kind of provider: `local`, `s3`, `gcs`, `azure-blob`, `webdav`, `bunny-storage`, `bunny-stream`. It declares its capabilities, credentials and settings, and its own words for its block, its libraries and its files. | `name`, `terms` (`block`, `library`, `file`), `capabilities`, `credentialNames`, `settingsSchema` | It is code, not a table; `PROVIDERS` turns modules on. |
| Attachment | 2 | A small file attached to a file, such as a caption or a thumbnail, at most 5 MiB. Its content is at the provider; the service keeps its sheet. | `kind`, `key`, `media_type`, `language`, `label`, `origin` (`manual`, `generated`), `sha256` | `provider_ref` and `size_bytes` are in the data model. |
| ReadGrant | 2 | A permission to read one rendition of a file through an address of the service, until it expires, runs out of uses or is revoked. | `uuid`, `rendition`, `expires_at`, `max_uses`, `uses`, `revoked_at` | The token is never kept; only its SHA-256. |
| LibraryCredential | 3 | One credential of a library: a value encrypted with the master key, or a reference to a mounted secret. | `name`, `source` (`value`, `reference`), `last4`, `set_at` | The encrypted value is never answered. |
| Folder | 3 | A grouping of files inside a library, identified by its path. | `path` | A file names its folder by path. |
| Upload | 3 | A permission to send the content of a new file that has not ended yet. | `protocol`, `expires_at` | The token of an upload through the service is kept only as SHA-256. |
| Rendition | 3 | A version of a file that can be read: the original, or one the provider made, such as a resolution of a video. | `key`, `kind`, `media_type`, `has_audio`, `has_video`, `size_bytes` | It is told by the provider when asked, not stored. |
| Order | 3 | A message of another service that asks for a read grant (`issue_read_grant`), for read grants to be revoked (`revoke_read_grant`), or for an attachment to be stored (`store_attachment`) or read (`read_attachment`). | `uuid`, `request`, `requester`, `file`, `rendition`, `attachment`, `replace`, `grants` | It is kept as a message of the inbox and a job. |
| Event | 3 | A fact the service publishes on the bus after a change, or the answer to an order. | `uuid`, `fired_at`, type, body | It is a row of the outbox until it is published. |
| Task | 4 | Work too long for one call: a library synchronisation or a large batch, with its progress. | `uuid`, `kind`, `status`, `total`, `done`, `failed`, `result` | |
| Job | 4 | One unit of background work in the queue: a notice, an upload check, a page of a synchronisation, a batch, an order, a retention sweep. | `type`, `status`, `details`, `priority`, `attempts`, `dedupe_key`, `available_at` | The lease columns are in the data model. |
| DeletionMark | 4 | The mark a deleted file leaves, so that a late notice or page does not bring it back. | library and `provider_ref`, `deleted_at` | |
| AuditEntry | 4 | Who did what through the API, and every refusal. | `subject`, `action`, `target`, `target_uuid`, `result` | Never content, never a credential. |

## Business rules

| ID | Rule | Entities | Source |
| --- | --- | --- | --- |
| RN-001 | Every identifier the service shows is a `uuid`; no internal identifier of the database leaves it. | File, ReadGrant, Task, Event | `FileMapper` |
| RN-002 | A library is known by its provider and its `external_id`, never changed, and a place of a provider is registered once; a library an identity may not see answers as if it did not exist. | Library | `LibraryNames`, `LibraryAccess`, `LibraryResolver.find` |
| RN-003 | Credentials are checked at the provider before they are kept, kept encrypted or as references, and never returned: only their name, source, date and the last four characters of a value of at least 12. | LibraryCredential | `LibrariesService.setCredentials` |
| RN-004 | A file becomes `available` only when the provider says its content is ready, also when the provider had given up preparing it (`provider_processing_failed`), never when its content was refused or did not arrive in time; a `pending_upload` file the provider does not have is not deleted. | File | `FileStateService.apply` |
| RN-005 | Every change writes its event in the same transaction: there is no change without its event and no event without its change. | Event | `EventOutbox.record` |
| RN-006 | A change publishes `file_updated` only with the fields that really changed, and nothing when nothing did. | File, Event | `FilesService.applyChanges`, `FileStateService.apply` |
| RN-007 | A batch changes or deletes up to 10,000 files; up to 100 are done inside the call, more become a task. | File, Task | `BATCH_SYNC_LIMIT` in `files.service.ts` |
| RN-008 | A read grant works only while it is not revoked, not expired and has uses left; its use is counted in one conditional statement, and only the SHA-256 of its token is kept. | ReadGrant | `GrantsService.redeem` |
| RN-009 | A grant lasts at most `READ_GRANT_MAX_SECONDS`; the address of the provider it leads to lasts `READ_URL_SECONDS`. | ReadGrant | `GrantsService.issue`, `GrantsService.redeem` |
| RN-010 | A grant is issued only for an `available` file and a rendition the provider has. | ReadGrant, File, Rendition | `GrantsService.create`, `IssueReadGrantRunner` |
| RN-011 | An attachment written with `If-None-Match: *` is written only when none exists, one with `If-Match` only when its fingerprint is that one; an attachment is at most 5 MiB. | Attachment | `AttachmentsService.conditionHolds`, `ATTACHMENT_MAX_BYTES` |
| RN-012 | A file deleted through the service leaves a mark, and a notice or a synchronisation does not bring it back while the mark is kept; creating a file at the same place of the provider removes the mark. | DeletionMark, File | `FileStateService.forget`, `mark`; `FilesService.create` |
| RN-013 | A synchronisation removes, at its end, only the `available` files created before it started that the provider did not list. | File, Task | `LibrarySyncPageRunner.finish` |
| RN-014 | There is one synchronisation at a time per library; asking again answers the one queued or running. | Task | `LibrariesService.synchronise` |
| RN-015 | A provider notice is a hint: its signature is checked and the state is read from the provider before anything changes. | File, Job | `WebhooksService.receive`, `ProviderNotificationRunner` |
| RN-016 | An order is run and answered once, however often it is delivered or its job runs: the inbox keys it by message id, the queue by its `uuid`, and its answer has a `uuid` derived from it. | Order, Event | `OrderSubscriberService`, `ProcessIdentityRegistry`, `OrderAnswers` |
| RN-017 | An order with `replace: generated_only` never replaces an attachment written by a person, even one written while the order runs; `never` writes only when there is none. | Order, Attachment | `AttachmentReplacePolicy.decide`, `StoreAttachmentRunner` |
| RN-018 | A job that runs out of attempts ends `FAILED`, publishes `notification_generated`, closes its task and answers its order with `retries_exhausted`, in one transaction. | Job, Task, Order | `FileManagerWorker.saveResult` |
| RN-019 | The same job is not queued twice while one is unfinished. | Job | `ProcessQueueService.enqueue`, `ProcessIdentityRegistry` |
| RN-020 | A `source_url` must be HTTPS to a public host, or to one of `SOURCE_URL_ALLOWED_HOSTS`. | File | `AddressGuard.check` |
| RN-021 | Operational records are deleted when their retention passes: finished and failed jobs, provider calls, audit lines, messages, metrics, deletion marks, tasks, grants and expired uploads. | Job, AuditEntry, DeletionMark, Task, ReadGrant, Upload | `RetentionRunner` |
| RN-022 | The address of a grant answered through the bus travels sealed for its requester when the service has the requester's key; otherwise it travels in clear. | ReadGrant, Event | `FieldSealer.seal` |
| RN-023 | For `audio`, a grant reads the lightest rendition with audio that the provider serves now: each candidate is read by one byte, the lightest first, and one that fails is passed over. With a single candidate nothing is read; when none can be read the lightest is given. | ReadGrant, Rendition | `RenditionPicker.lightestWithAudio`, `RenditionChoice.withAudio` |

## Lifecycles

Each entity with a lifecycle of its own has a state diagram in the folder `entity-states`.

### File

![Lifecycle of a file](./entity-states/file.svg)

### Read grant

![Lifecycle of a read grant](./entity-states/read-grant.svg)

### Task

![Lifecycle of a task](./entity-states/task.svg)

### Job

![Lifecycle of a job](./entity-states/job.svg)

### Order

![Lifecycle of an order](./entity-states/order.svg)
