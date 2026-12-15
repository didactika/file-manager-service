---
id: UC-008
name: receiveProviderNotice
title: Recibir un aviso del proveedor
status: draft
origin: code
sourceOfTruth: code
---

# UC-008 Recibir un aviso del proveedor — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/receiveProviderNotice/README.md) | [Análisis](../../../analysis/use-cases/receiveProviderNotice/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/receiveProviderNotice/README.md) | [Pruebas](../../../implementation/use-cases/receiveProviderNotice/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/receiveProviderNotice/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `WebhooksController.receive` | controlador | `src/modules/webhooks/webhooks.controller.ts` |
| `WebhooksService.receive` | servicio | `src/modules/webhooks/webhooks.service.ts` |
| `StorageProvider.verifyNotice` | módulo de proveedor | `src/modules/providers/bunny/bunny-stream.provider.ts` |
| `ProviderNotificationRunner` | ejecutor de trabajos | `src/modules/worker/runners/provider-notification.runner.ts` |
| `FileStateService.apply` | servicio | `src/modules/files/file-state.service.ts` |
| `ProcessIdentityRegistry` (biblioteca y lugar) | cola | `src/modules/queue/process-identity.registry.ts` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `POST /v1/providers/{provider}/webhooks/{external_id}` | el cuerpo en bruto del proveedor y su cabecera de firma | `202` con `accepted: true` | `401 invalid_signature`, `404`, `501 not_supported` |
| Eventos `file_available`, `file_updated`, `file_deleted` | lo que cambió | filas en la bandeja de salida | ninguno |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `operations.process_queue` | inserción de `PROVIDER_NOTIFICATION` |
| `file_manager.file` | lectura, actualización, borrado |
| `operations.deleted_record` | inserción o actualización cuando un archivo disponible ya no está |
| `operations.audit_log` | inserción para un aviso rechazado |
| `resilientmq.outbox_events` | inserción |
