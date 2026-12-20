---
id: UC-008
name: receiveProviderNotice
title: Recibir un aviso del proveedor
status: draft
origin: code
sourceOfTruth: code
---

# UC-008 Recibir un aviso del proveedor — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/receiveProviderNotice/README.md) | [Análisis](../../../analysis/use-cases/receiveProviderNotice/README.md) | [Diseño](../../../design/use-cases/receiveProviderNotice/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/receiveProviderNotice/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/receiveProviderNotice/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `WebhooksController.receive` | controlador | `src/modules/webhooks/webhooks.controller.ts:29` | sí |
| `WebhooksService.receive` | servicio | `src/modules/webhooks/webhooks.service.ts:41` | sí |
| `BunnyStreamProvider.verifyNotice` | módulo de proveedor | `src/modules/providers/bunny/bunny-stream.provider.ts:343` | sí |
| `ProviderNotificationRunner.run` | ejecutor de trabajos | `src/modules/worker/runners/provider-notification.runner.ts:28` | sí |
| `FileStateService.apply` | servicio | `src/modules/files/file-state.service.ts:71` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "turns a signed notice of Bunny Stream into the state read from Bunny" | flujo principal, RN-015 | `tests/integration/worker.spec.ts:137` |
| "accepts only notices signed for its library" | A1 | `tests/providers/bunny.spec.ts:181` |
| "writes every refusal to the audit log" | A1 | `tests/integration/api-flow.spec.ts:547` |
