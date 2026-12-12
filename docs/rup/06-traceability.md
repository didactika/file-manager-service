# Traceability

| Requirement | Code | Tests |
|---|---|---|
| UC-1 Register a library and its credentials | `modules/libraries` | `tests/integration/api-flow.spec.ts`, `tests/integration/worker.spec.ts` (credentials by reference) |
| UC-2 Upload a file | `modules/files/files.service.ts`, `modules/uploads` | `api-flow.spec.ts`, `providers/*.spec.ts` (direct uploads) |
| UC-3 Find, change and delete files | `modules/files`, `modules/worker/runners/batch.runner.ts` | `api-flow.spec.ts`, `worker.spec.ts` (batch as task) |
| UC-4 Read grants | `modules/grants` | `api-flow.spec.ts`, `contract/openapi.spec.ts` |
| UC-5 Attachments | `modules/attachments` | `api-flow.spec.ts`, `providers/*.spec.ts` |
| UC-6 Synchronisation | `modules/worker/runners/library-sync*.ts` | `worker.spec.ts` |
| UC-7 Provider notices | `modules/webhooks`, `provider-notification.runner.ts` | `worker.spec.ts`, `providers/bunny.spec.ts` |
| UC-8 Operation | `modules/operations`, `retention.runner.ts`, `file-manager.worker.ts` | `api-flow.spec.ts`, `worker.spec.ts` |
| BR-1 Identifiers | `files/file.mapper.ts` | `contract/*.spec.ts` |
| BR-2 Hidden libraries | `auth/library-access.ts` | `api-flow.spec.ts`, `unit/auth.spec.ts` |
| BR-3 No credential leaves | `secrets`, `libraries.service.ts` | `worker.spec.ts`, `providers/bunny.spec.ts` |
| BR-4 Facts with their change | `events/event-outbox.ts` | `integration/publisher.spec.ts`, `contract/asyncapi.spec.ts` |
| BR-5 Pending is not deleted | `files/file-state.service.ts` | `worker.spec.ts` |
| BR-6 Languages and metadata | `types/api/api.schemas.ts` | `api-flow.spec.ts` |
| Every provider behaves the same | `providers/core` | `tests/support/provider-harness.ts` |
| Configuration per runtime | `config` | `unit/shared.spec.ts` |
