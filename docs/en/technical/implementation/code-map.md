---
id: MAP
status: draft
origin: code
sourceOfTruth: code
---

# Code map

| Model element | Kind | Code location | Verified |
| --- | --- | --- | --- |
| Library, LibraryCredential, File, Folder, Attachment, Upload, ReadGrant, Task | tables | `src/database/prisma/schemas/file-manager.prisma` | yes |
| Job, provider call log, AuditEntry, DeletionMark | tables | `src/database/prisma/schemas/operations.prisma` | yes |
| Event, Order (outbox and inbox) | tables | `src/database/prisma/schemas/resilientmq.prisma` | yes |
| Runtimes and the modules each loads | constant | `src/app.module.ts:16` | yes |
| Variables per runtime | folder | `src/config/schemas/` | yes |
| Access guard | class | `src/modules/auth/auth.guard.ts:20` | yes |
| Service keys | class | `src/modules/auth/service-key.store.ts:35` | yes |
| Libraries an identity may see | class | `src/modules/auth/library-access.ts:12` | yes |
| Audit entries | class | `src/modules/audit/audit.service.ts:18` | yes |
| Encrypted credentials | class | `src/modules/secrets/secret-store.service.ts:23` | yes |
| Library manager | class | `src/modules/libraries/libraries.service.ts:25` | yes |
| Opening a library for a call | class | `src/modules/libraries/library.resolver.ts:18` | yes |
| The name of a library: provider and external id | class | `src/modules/libraries/library-names.ts:7` | yes |
| File manager | class | `src/modules/files/files.service.ts:37` | yes |
| File state keeper | class | `src/modules/files/file-state.service.ts:22` | yes |
| Deletion mark | method | `src/modules/files/file-state.service.ts:129` | yes |
| Folders | class | `src/modules/folders/folders.service.ts:15` | yes |
| Grant manager | class | `src/modules/grants/grants.service.ts:28` | yes |
| Use of a grant, counted in one update | method | `src/modules/grants/grants.service.ts:135` | yes |
| Attachment manager | class | `src/modules/attachments/attachments.service.ts:32` | yes |
| Replace policy | method | `src/modules/attachments/attachment-replace-policy.ts:24` | yes |
| Upload through the service | class | `src/modules/uploads/uploads.service.ts:17` | yes |
| Notice intake | class | `src/modules/webhooks/webhooks.service.ts:17` | yes |
| Tasks | class | `src/modules/tasks/tasks.service.ts:16` | yes |
| Provider core | class | `src/modules/providers/core/storage-provider.ts:26` | yes |
| Object store core | class | `src/modules/providers/core/object-store.provider.ts:35` | yes |
| Provider modules turned on | class | `src/modules/providers/core/provider-registry.ts:17` | yes |
| Limits, retries and log of provider calls | class | `src/modules/providers/core/provider-calls.service.ts:23` | yes |
| Notice signature check | method | `src/modules/providers/bunny/bunny-stream.provider.ts:264` | yes |
| Event outbox | class | `src/modules/events/event-outbox.ts:20` | yes |
| Publisher | class | `src/modules/events/event-publisher.service.ts:13` | yes |
| Signatures, checks and sealed fields of messages | classes | `src/modules/events/security/` | yes |
| Order intake | class | `src/modules/orders/order-subscriber.service.ts:39` | yes |
| Order answers | class | `src/modules/orders/order-answers.ts:20` | yes |
| Job queue: enqueue and claim | methods | `src/modules/queue/process-queue.service.ts:109`, `src/modules/queue/process-queue.service.ts:204` | yes |
| Job outcomes, retries and leases | class | `src/modules/queue/base.worker.ts:26` | yes |
| Duplicate keys per job type | class | `src/modules/queue/process-identity.registry.ts:16` | yes |
| Worker | class | `src/modules/worker/file-manager.worker.ts:44` | yes |
| Runners of notices, upload checks, synchronisations, batches and retention | folder | `src/modules/worker/runners/` | yes |
| Runner of a read grant order | class | `src/modules/grants/issue-read-grant.runner.ts:28` | yes |
| Runner of an attachment order | class | `src/modules/attachments/store-attachment.runner.ts:29` | yes |
| Queue, metrics and health | class | `src/modules/operations/operations.service.ts:16` | yes |
