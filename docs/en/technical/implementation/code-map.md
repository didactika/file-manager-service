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
| Library manager | class | `src/modules/libraries/libraries.service.ts:26` | yes |
| Opening a library for a call | class | `src/modules/libraries/library.resolver.ts:27` | yes |
| The name of a library: provider and external id | class | `src/modules/libraries/library-names.ts:7` | yes |
| File manager | class | `src/modules/files/files.service.ts:45` | yes |
| File state keeper | class | `src/modules/files/file-state.service.ts:40` | yes |
| Deletion mark | method | `src/modules/files/file-state.service.ts:249` | yes |
| Folders | class | `src/modules/folders/folders.service.ts:15` | yes |
| Grant manager | class | `src/modules/grants/grants.service.ts:50` | yes |
| Use of a grant, counted in one update | method | `src/modules/grants/grants.service.ts:231` | yes |
| Attachment manager | class | `src/modules/attachments/attachments.service.ts:44` | yes |
| Replace policy | method | `src/modules/attachments/attachment-replace-policy.ts:24` | yes |
| Upload through the service | class | `src/modules/uploads/uploads.service.ts:26` | yes |
| Notice intake | class | `src/modules/webhooks/webhooks.service.ts:23` | yes |
| Database clock | class | `src/database/database-clock.ts:9` | yes |
| Renditions kept per file | class | `src/modules/files/renditions-cache.ts:19` | yes |
| Watch of a streamed read | class | `src/modules/grants/grant-stream-watch.ts:15` | yes |
| Deadline of provider calls | class | `src/modules/providers/core/provider-call-deadline.ts:12` | yes |
| Libraries of each requester of orders | class | `src/modules/orders/order-access.ts:17` | yes |
| Tasks | class | `src/modules/tasks/tasks.service.ts:21` | yes |
| Provider core | class | `src/modules/providers/core/storage-provider.ts:26` | yes |
| Object store core | class | `src/modules/providers/core/object-store.provider.ts:35` | yes |
| Provider modules turned on | class | `src/modules/providers/core/provider-registry.ts:17` | yes |
| Limits, retries and log of provider calls | class | `src/modules/providers/core/provider-calls.service.ts:34` | yes |
| Notice signature check | method | `src/modules/providers/bunny/bunny-stream.provider.ts:334` | yes |
| Event outbox | class | `src/modules/events/event-outbox.ts:20` | yes |
| Publisher | class | `src/modules/events/event-publisher.service.ts:15` | yes |
| Signatures, checks and sealed fields of messages | classes | `src/modules/events/security/` | yes |
| Order intake | class | `src/modules/orders/order-subscriber.service.ts:44` | yes |
| Order answers | class | `src/modules/orders/order-answers.ts:24` | yes |
| Job queue: enqueue and claim | methods | `src/modules/queue/process-queue.service.ts:116`, `src/modules/queue/process-queue.service.ts:211` | yes |
| Job outcomes, retries and leases | class | `src/modules/queue/base.worker.ts:26` | yes |
| Duplicate keys per job type | class | `src/modules/queue/process-identity.registry.ts:16` | yes |
| Worker | class | `src/modules/worker/file-manager.worker.ts:56` | yes |
| Runners of notices, upload checks, synchronisations, batches and retention | folder | `src/modules/worker/runners/` | yes |
| Runner of a read grant order | class | `src/modules/grants/issue-read-grant.runner.ts:34` | yes |
| Runner of an attachment order | class | `src/modules/attachments/store-attachment.runner.ts:29` | yes |
| Runner of an attachment read order | class | `src/modules/attachments/read-attachment.runner.ts:31` | yes |
| Runner of a revocation order | class | `src/modules/grants/revoke-read-grant.runner.ts:26` | yes |
| Removal at the provider of what no file owns | class | `src/modules/files/provider-cleanup.ts:28` | yes |
| Scheduler of library synchronisations | class | `src/modules/worker/library-sync.scheduler.ts:28` | yes |
| Queue, metrics and health | class | `src/modules/operations/operations.service.ts:16` | yes |
