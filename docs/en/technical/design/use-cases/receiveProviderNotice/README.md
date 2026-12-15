---
id: UC-008
name: receiveProviderNotice
title: Receive a provider notice
status: draft
origin: code
sourceOfTruth: code
---

# UC-008 Receive a provider notice — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/receiveProviderNotice/README.md) | [Analysis](../../../analysis/use-cases/receiveProviderNotice/README.md) | **Design** | [Implementation](../../../implementation/use-cases/receiveProviderNotice/README.md) | [Tests](../../../implementation/use-cases/receiveProviderNotice/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/receiveProviderNotice/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `WebhooksController.receive` | controller | `src/modules/webhooks/webhooks.controller.ts` |
| `WebhooksService.receive` | service | `src/modules/webhooks/webhooks.service.ts` |
| `StorageProvider.verifyNotice` | provider module | `src/modules/providers/bunny/bunny-stream.provider.ts` |
| `ProviderNotificationRunner` | job runner | `src/modules/worker/runners/provider-notification.runner.ts` |
| `FileStateService.apply` | service | `src/modules/files/file-state.service.ts` |
| `ProcessIdentityRegistry` (library and place) | queue | `src/modules/queue/process-identity.registry.ts` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `POST /v1/providers/{provider}/webhooks/{external_id}` | the raw body of the provider and its signature header | `202` with `accepted: true` | `401 invalid_signature`, `404`, `501 not_supported` |
| Events `file_available`, `file_updated`, `file_deleted` | what changed | rows in the outbox | none |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `operations.process_queue` | insert `PROVIDER_NOTIFICATION` |
| `file_manager.file` | read, update, delete |
| `operations.deleted_record` | upsert when an available file is gone |
| `operations.audit_log` | insert for a refused notice |
| `resilientmq.outbox_events` | insert |
