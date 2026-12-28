---
id: UC-019
name: orderAttachmentContent
title: Pedir por el bus el contenido de un adjunto
status: draft
origin: code
sourceOfTruth: code
---

# UC-019 Pedir por el bus el contenido de un adjunto — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/orderAttachmentContent/README.md) | [Análisis](../../../analysis/use-cases/orderAttachmentContent/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/orderAttachmentContent/README.md) | [Pruebas](../../../implementation/use-cases/orderAttachmentContent/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/orderAttachmentContent/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `OrderSubscriberService` | consumidor de órdenes | `src/modules/orders/order-subscriber.service.ts` |
| `ReadAttachmentRunner` | ejecutor de trabajos | `src/modules/attachments/read-attachment.runner.ts` |
| `AttachmentChoice` | criterio | `src/modules/attachments/attachment-choice.ts` |
| `AttachmentsService.stored`, `read` | servicio | `src/modules/attachments/attachments.service.ts` |
| `OrderAnswers` | servicio | `src/modules/orders/order-answers.ts` |
| `ReadAttachmentOrderSchema` | esquema | `src/modules/orders/order.schemas.ts` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `<EVENT_NAMESPACE>.read_attachment` | `request`, `requester`, `file`, `attachment` | `attachment_read` | `attachment_read_refused` |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `resilientmq.inbox_events` | inserción |
| `operations.process_queue` | inserción de `READ_ATTACHMENT` |
| `file_manager.file`, `attachment` | lectura |
| `operations.order_answer`, `resilientmq.outbox_events` | inserción de la respuesta |
