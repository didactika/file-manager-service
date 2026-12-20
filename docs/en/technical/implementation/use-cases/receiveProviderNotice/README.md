---
id: UC-008
name: receiveProviderNotice
title: Receive a provider notice
status: draft
origin: code
sourceOfTruth: code
---

# UC-008 Receive a provider notice — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/receiveProviderNotice/README.md) | [Analysis](../../../analysis/use-cases/receiveProviderNotice/README.md) | [Design](../../../design/use-cases/receiveProviderNotice/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/receiveProviderNotice/README.md#tests) |

Design: [README](../../../design/use-cases/receiveProviderNotice/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `WebhooksController.receive` | controller | `src/modules/webhooks/webhooks.controller.ts:29` | yes |
| `WebhooksService.receive` | service | `src/modules/webhooks/webhooks.service.ts:41` | yes |
| `BunnyStreamProvider.verifyNotice` | provider module | `src/modules/providers/bunny/bunny-stream.provider.ts:343` | yes |
| `ProviderNotificationRunner.run` | job runner | `src/modules/worker/runners/provider-notification.runner.ts:28` | yes |
| `FileStateService.apply` | service | `src/modules/files/file-state.service.ts:63` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "turns a signed notice of Bunny Stream into the state read from Bunny" | main flow, RN-015 | `tests/integration/worker.spec.ts:137` |
| "accepts only notices signed for its library" | A1 | `tests/providers/bunny.spec.ts:181` |
| "writes every refusal to the audit log" | A1 | `tests/integration/api-flow.spec.ts:547` |
