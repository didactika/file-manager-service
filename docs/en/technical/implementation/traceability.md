---
title: Traceability
summary: Where each use case and business rule lives in the code, and which tests cover it.
order: 10
---

# Traceability

This document points each requirement to the code that carries it out and the tests that cover it. The use cases and rules are those of [Use cases](../requirements/use-cases.md).

Paths are given from `src/modules/` for the modules, from `src/` for the rest of the code (`config/`, `shared/`, `types/`) and from `tests/` for the tests. The integration tests run against PostgreSQL, RabbitMQ and real servers or simulators of the providers started by `tests/compose.yaml` (S3, Google Cloud Storage, Azure, WebDAV), and a stand-in for Bunny (`support/fake-bunny.ts`). The contract tests check the service against `docs/api/openapi.yaml` and `docs/api/asyncapi.yaml`.

## Use cases

| Requirement | Code | Tests |
|---|---|---|
| UC-1 Register a library and its credentials | `libraries/libraries.service.ts`, `libraries/library.resolver.ts`, `secrets/secret-store.service.ts` | `integration/api-flow.spec.ts`, `integration/worker.spec.ts` (credentials by reference) |
| UC-2 Upload a file | `files/files.service.ts` (`create`), `uploads/uploads.service.ts`, `worker/runners/upload-verification.runner.ts` | `integration/api-flow.spec.ts`, `integration/worker.spec.ts` ("checks an upload the provider did not announce"), `providers/*.spec.ts` (direct uploads) |
| UC-3 Find, change and delete files | `files/files.service.ts`, `folders/folders.service.ts`, `worker/runners/batch.runner.ts`, `tasks/tasks.service.ts` | `integration/api-flow.spec.ts`, `integration/worker.spec.ts` ("runs a large batch as a task…") |
| UC-4 Share a file with a read grant | `grants/grants.service.ts`, `grants/grants.controller.ts` | `integration/api-flow.spec.ts`, `contract/openapi.spec.ts` |
| UC-5 Keep attachments | `attachments/attachments.service.ts`, `attachments/attachments.controller.ts` | `integration/api-flow.spec.ts`, `providers/*.spec.ts` |
| UC-6 Synchronise a library | `worker/runners/library-sync.runner.ts`, `worker/runners/library-sync-page.runner.ts` | `integration/worker.spec.ts` ("adopts what was created outside…", "answers with the running synchronisation…") |
| UC-7 Receive a provider notice | `webhooks/webhooks.service.ts`, `worker/runners/provider-notification.runner.ts`, `providers/bunny/bunny-stream.provider.ts` (`verifyNotice`) | `integration/worker.spec.ts` ("turns a signed notice of Bunny Stream…"), `providers/bunny.spec.ts` |
| UC-8 Operate the service | `operations/*`, `worker/runners/retention.runner.ts`, `worker/file-manager.worker.ts` | `integration/api-flow.spec.ts`, `integration/worker.spec.ts` ("removes what passed its retention…", "publishes notification_generated…") |
| UC-9 Read grants and attachments through the bus | `orders/order-subscriber.service.ts`, `orders/order-answers.ts`, `orders/order-identity.ts`, `grants/issue-read-grant.runner.ts`, `grants/rendition-choice.ts`, `attachments/store-attachment.runner.ts`, `attachments/attachment-replace-policy.ts`, `events/security/*` | `integration/orders.spec.ts`, `unit/orders.spec.ts`, `unit/message-security.spec.ts`, `contract/asyncapi.spec.ts` |

## Business rules

| Rule | Code | Tests |
|---|---|---|
| BR-1 Identifiers | `files/file.mapper.ts` | `contract/*.spec.ts` |
| BR-2 Hidden libraries | `auth/library-access.ts` | `integration/api-flow.spec.ts`, `unit/auth.spec.ts` |
| BR-3 No credential leaves | `secrets/secret-store.service.ts`, `libraries/libraries.service.ts`, `providers/core/provider.error.ts` | `integration/worker.spec.ts`, `providers/bunny.spec.ts` |
| BR-4 Events with their change | `events/event-outbox.ts` | `integration/publisher.spec.ts`, `contract/asyncapi.spec.ts` |
| BR-5 Pending is not deleted | `files/file-state.service.ts` (`apply`), `worker/runners/library-sync-page.runner.ts` (`finish`, which removes only `available` files) | `integration/worker.spec.ts` |
| BR-6 Languages and metadata | `types/api/api.schemas.ts` | `integration/api-flow.spec.ts` |
| BR-7 One answer per order | `orders/order-answers.ts`, `queue/process-identity.registry.ts`, `worker/file-manager.worker.ts` (`answerExhausted`) | `integration/orders.spec.ts` ("queues one job per issue_read_grant however often it arrives and answers it once…"), `integration/worker.spec.ts` ("answers an order whose job ran out of attempts, once"), `unit/orders.spec.ts` |
| BR-8 A person's attachment is kept | `attachments/attachment-replace-policy.ts`, `attachments/store-attachment.runner.ts` | `integration/orders.spec.ts` ("keeps a caption a person wrote…"), `unit/orders.spec.ts` |
| BR-9 Deleted files stay deleted | `files/file-state.service.ts` (`mark`), `worker/runners/library-sync-page.runner.ts`, `worker/runners/provider-notification.runner.ts` | `integration/worker.spec.ts` ("…does not bring back deleted files") |

## Qualities and cross-cutting concerns

| Requirement | Code | Tests |
|---|---|---|
| Every provider behaves the same | `providers/core/*` | `support/provider-harness.ts`, `providers/object-stores.spec.ts`, `providers/bunny.spec.ts` |
| Configuration per runtime | `config/schemas/*.ts`, `config/environment.validator.ts` | `unit/shared.spec.ts`, `unit/orders.spec.ts` ("needs the broker and the order queue in the subscriber…") |
| Signed and sealed messages | `events/security/*` | `unit/message-security.spec.ts`, `integration/publisher.spec.ts` ("…once, signed"), `integration/orders.spec.ts` ("acts as the key that signed the order…") |
| Requests and memory figures | `tools/bench.mjs` | Run by hand; see [Performance](page:studies/performance) |
