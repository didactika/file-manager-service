---
id: RQ
status: draft
origin: code
sourceOfTruth: code
---

# Requirements catalogue

## Functional

| ID | Requirement | Priority | Origin | Use cases |
| --- | --- | --- | --- | --- |
| RF-001 | An operator can list the provider modules of the deployment, each with the schema of its block, register a library of a module that is turned on, named by its provider and by what identifies it there and with settings checked by the module, list the libraries of every provider or of one, change its name or settings, and remove it while its content stays at the provider. | Must | `ProviderCatalogue`, `LibrariesService.register`, `update`, `remove` | UC-001 |
| RF-002 | An operator can set and rotate the credentials of a library, as values or as references to mounted secrets; they are checked at the provider before they are kept and are never returned. | Must | `LibrariesService.setCredentials`, `SecretStore` | UC-001 |
| RF-003 | An application can create a file and receive a grant to upload its content straight to the provider, an address of the service when the module cannot sign, or have the provider copy it from an HTTPS address. | Must | `FilesService.create`, `UploadsService.receive` | UC-002 |
| RF-004 | A file becomes available only when the provider has its content, learned from an upload through the service, a provider notice or a check repeated every few seconds while the file is new and less often afterwards. | Must | `FileStateService.apply`, `UploadVerificationRunner` | UC-002, UC-008 |
| RF-005 | An application can list files with filters and pages, read them, change their name, folder and metadata, read their state again at the provider and delete them, one by one or up to 10,000 at a time. | Must | `FilesService`, `BatchRunner`, `TasksService` | UC-003, UC-012 to UC-015 |
| RF-006 | An application can list, create and delete folders of a library; a folder that holds files is not deleted. | Should | `FoldersService` | UC-016, UC-017, UC-018 |
| RF-007 | An application can issue a read grant for a rendition of an available file, with an expiry and a number of uses, and revoke it. | Must | `GrantsService.create`, `revoke` | UC-004 |
| RF-008 | Anyone with the address of a valid grant can read the file: redirected to an address the provider signed for a few minutes, or served by the service when the module cannot sign. | Must | `GrantsService.redeem` | UC-005 |
| RF-009 | An application can store, list, read and delete the attachments of a file, one by one with write conditions or up to 64 at once. | Must | `AttachmentsService` | UC-006 |
| RF-010 | An operator can synchronise a library with its provider: files created outside are adopted, known ones brought in line and missing available ones removed. | Should | `LibrariesService.synchronise`, `LibrarySyncPageRunner` | UC-007 |
| RF-011 | The service takes signed notices of the providers and applies the state it reads from the provider. | Should | `WebhooksService`, `ProviderNotificationRunner` | UC-008 |
| RF-012 | An operator can read health, the queue and the figures of the last hour; failed jobs are announced with `notification_generated`, and operational records are deleted after their retention. | Must | `OperationsService`, `FileManagerWorker`, `RetentionRunner` | UC-009 |
| RF-013 | Another service can ask for a read grant with the order `issue_read_grant` and receives one answer, `read_grant_issued` or `read_grant_refused`. | Should | `OrderSubscriberService`, `IssueReadGrantRunner` | UC-010 |
| RF-014 | Another service can ask for an attachment to be stored with the order `store_attachment`, saying whether an existing one may be replaced, and receives one answer, `attachment_stored` or `attachment_refused`. | Should | `OrderSubscriberService`, `StoreAttachmentRunner` | UC-011 |
| RF-015 | Every change to a library, a file or an attachment is published as an event on the message broker, with the change. | Must | `EventOutbox`, `EventPublisherService` | UC-001, UC-002, UC-006 to UC-008, UC-013 to UC-015 |
| RF-016 | Another service can ask for the content of an attachment with the order `read_attachment` and receives one answer, `attachment_read` or `attachment_read_refused`. | Should | `OrderSubscriberService`, `ReadAttachmentRunner` | UC-019 |
| RF-017 | Another service can revoke the read grants its orders obtained with the order `revoke_read_grant` and receives one answer, `read_grant_revoked` or `read_grant_revocation_refused`. | Should | `OrderSubscriberService`, `RevokeReadGrantRunner` | UC-020 |
| RF-018 | An operator can create a service key and the keys that sign and seal messages with a command that stores nothing. | Must | `main.keys` | UC-021 |

## Non-functional

| ID | Quality attribute | Requirement | Measure | Priority |
| --- | --- | --- | --- | --- |
| RNF-001 | Bandwidth | No byte of content passes through the service when the module can sign. | Signed uploads for `s3`, `gcs`, `azure-blob` and `bunny-stream`; signed reads also for `bunny-storage`; `capabilities` of each module | Must |
| RNF-002 | Memory | Content that does pass through the service is streamed, never kept whole in memory nor on disk. | A counting stream stops an upload over `PROXY_UPLOAD_MAX_BYTES`; 61 MiB more than 282 MiB at rest for a stream of 1 GiB, measured on a laptop ([Performance](page:studies/performance)) | Must |
| RNF-003 | Latency | Reading one record of the service answers fast under load. | 9 ms at p95 for one file with 16 clients, measured on a laptop ([Performance](page:studies/performance)) | Should |
| RNF-004 | Security | Provider credentials never leave the service and are stored encrypted; tokens of grants and uploads are stored as fingerprints. | AES-256-GCM with a 32-byte master key outside the database; SHA-256 of tokens; service keys as Argon2id fingerprints in the keys file | Must |
| RNF-005 | Security | Every route needs a credential with the scope of the route, except health, grant reading, uploads through the service and signed provider notices. | `AuthGuard` with `RequireScope` on every route and `PublicRoute` on five; refusals written to `operations.audit_log` | Must |
| RNF-006 | Security | Requests are limited per identity, and failed authentications and requests without a credential per address. | `RATE_LIMIT_PER_MINUTE` (600 by default), counted by the guard of the API once the credential is checked | Should |
| RNF-007 | Security | Orders can be required to be signed by trusted keys, and addresses in answers sealed for their requester. | Ed25519 signatures checked by `MessageGuard` as `EVENT_SIGNATURE_CHECK` says; X25519 and AES-256-GCM sealing by `FieldSealer` | Should |
| RNF-008 | Integrity | An event is published if and only if its change was saved. | Events written to `resilientmq.outbox_events` inside the transaction of the change | Must |
| RNF-009 | Correctness | Every provider module behaves the same. | One shared suite run against real servers or simulators of S3, Google Cloud Storage, Azure, WebDAV and a stand-in for Bunny | Must |
| RNF-010 | Portability | Each process loads only its modules and validates only the variables it reads; the service runs with Docker, Compose or Kubernetes. | `RUNTIME_NAME` and one Zod schema per group of variables; manifests in `etc/compose` and `etc/kubernetes` | Must |

## Business rules

Rules live in the [domain model dictionary](../domain/README.md#business-rules). Rules that change behaviour are repeated here with their ID.
