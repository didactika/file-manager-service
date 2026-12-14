---
id: UC-011
name: orderAttachment
title: Pedir un adjunto por el bus
status: draft
origin: code
sourceOfTruth: code
---

# UC-011 Pedir un adjunto por el bus — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/orderAttachment/README.md) | [Análisis](../../../analysis/use-cases/orderAttachment/README.md) | [Diseño](../../../design/use-cases/orderAttachment/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/orderAttachment/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/orderAttachment/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `OrderSubscriberService.takeAttachment` | suscriptor | `src/modules/orders/order-subscriber.service.ts:151` | sí |
| `OrderSubscriberService.queueAttachment` | suscriptor | `src/modules/orders/order-subscriber.service.ts:184` | sí |
| `StoreAttachmentRunner.run` | ejecutor de trabajos | `src/modules/attachments/store-attachment.runner.ts:42` | sí |
| `AttachmentReplacePolicy.decide` | regla | `src/modules/attachments/attachment-replace-policy.ts:24` | sí |
| `AttachmentsService.storeForOrder` | servicio | `src/modules/attachments/attachments.service.ts:143` | sí |
| `OrderAnswers.answer` | servicio | `src/modules/orders/order-answers.ts:80` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "keeps a caption a person wrote and replaces a generated one, as generated_only says" | paso 3, A3, RN-017 | `tests/integration/orders.spec.ts:214` |
| "stores when nothing is there, refuses an existing one with never and answers an invalid attachment at once" | flujo principal, A1, A3 | `tests/integration/orders.spec.ts:244` |
| "acts as the key that signed the order and writes it in the audit log" | paso 3 | `tests/integration/orders.spec.ts:263` |
| "answers an order whose job ran out of attempts, once" | A6, RN-018 | `tests/integration/worker.spec.ts:233` |
| "turns replace into write conditions or a refusal" | paso 3, RN-017 | `tests/unit/orders.spec.ts:22` |
| "validates the orders and tells an invalid attachment from an order that cannot be answered" | A1, A2 | `tests/unit/orders.spec.ts:50` |
