---
id: UC-011
name: orderAttachment
title: Pedir un adjunto por el bus
status: draft
origin: code
sourceOfTruth: code
---

# UC-011 Pedir un adjunto por el bus — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/orderAttachment/README.md) | [Análisis](../../../analysis/use-cases/orderAttachment/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/orderAttachment/README.md) | [Pruebas](../../../implementation/use-cases/orderAttachment/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/orderAttachment/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `OrderSubscriberService.takeAttachment`, `queueAttachment` | suscriptor | `src/modules/orders/order-subscriber.service.ts` |
| `StoreAttachmentRunner` | ejecutor de trabajos | `src/modules/attachments/store-attachment.runner.ts` |
| `AttachmentReplacePolicy.decide` | regla | `src/modules/attachments/attachment-replace-policy.ts` |
| `AttachmentsService.current`, `storeForOrder` | servicio | `src/modules/attachments/attachments.service.ts` |
| `OrderAnswers` | servicio | `src/modules/orders/order-answers.ts` |
| `StoreAttachmentOrderSchema`, `StoreAttachmentAddressSchema` | esquema | `src/modules/orders/order.schemas.ts` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| Orden `<EVENT_NAMESPACE>.store_attachment` | `uuid`, `fired_at`, `request`, `requester`, `file.uuid`, `attachment`, `replace` | un trabajo | se confirma sin respuesta si no es de confianza o no es válida |
| Respuesta `attachment_stored` | la orden | `file`, `attachment` (con `sha256`), `request`, `requester` | ninguno |
| Respuesta `attachment_refused` | la orden | `request`, `requester`, `file`, `attachment`, `failure` (`reason_code`, `message`, `retryable`) | `invalid_attachment`, `exists`, `superseded`, `manual_exists`, `file_not_found`, `retries_exhausted` |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `resilientmq.inbox_events` | inserción |
| `operations.process_queue` | inserción de `STORE_ATTACHMENT` |
| `file_manager.attachment` | lectura, inserción o actualización |
| `resilientmq.outbox_events` | lectura (¿tiene respuesta?), inserción de la respuesta |
| `operations.audit_log` | inserción |
