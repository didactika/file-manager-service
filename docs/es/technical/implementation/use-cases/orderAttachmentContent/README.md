---
id: UC-019
name: orderAttachmentContent
title: Pedir por el bus el contenido de un adjunto
status: draft
origin: code
sourceOfTruth: code
---

# UC-019 Pedir por el bus el contenido de un adjunto — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/orderAttachmentContent/README.md) | [Análisis](../../../analysis/use-cases/orderAttachmentContent/README.md) | [Diseño](../../../design/use-cases/orderAttachmentContent/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/orderAttachmentContent/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/orderAttachmentContent/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `OrderSubscriberService` | consumidor de órdenes | `src/modules/orders/order-subscriber.service.ts:44` | sí |
| `ReadAttachmentRunner` | ejecutor de trabajos | `src/modules/attachments/read-attachment.runner.ts:31` | sí |
| `AttachmentChoice.of` | criterio | `src/modules/attachments/attachment-choice.ts:22` | sí |
| `OrderAnswers.answer` | servicio | `src/modules/orders/order-answers.ts:110` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "reads the caption a person wrote, named by its language or by its key, and answers once with its sheet and its content" | pasos 1–5 | `tests/integration/orders.spec.ts:318` |
| "refuses a read_attachment that names no attachment, or names it both by its key and by its language, with invalid_order" | A1 | `tests/integration/orders.spec.ts:515` |
| "refuses an attachment larger than 1 MiB, one whose answer would not fit in a message, one that is not text, and a file that is not there" | A2, A3 | `tests/integration/orders.spec.ts:448` |
| "tries again when the provider cannot give the content, and answers once it can" | A4 | `tests/integration/orders.spec.ts:488` |
| "answers a read_attachment whose job ran out of attempts with what the order named, once" | A4, RN-018 | `tests/integration/worker.spec.ts:253` |
