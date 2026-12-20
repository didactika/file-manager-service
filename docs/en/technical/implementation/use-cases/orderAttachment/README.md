---
id: UC-011
name: orderAttachment
title: Order an attachment through the bus
status: draft
origin: code
sourceOfTruth: code
---

# UC-011 Order an attachment through the bus — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/orderAttachment/README.md) | [Analysis](../../../analysis/use-cases/orderAttachment/README.md) | [Design](../../../design/use-cases/orderAttachment/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/orderAttachment/README.md#tests) |

Design: [README](../../../design/use-cases/orderAttachment/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `OrderSubscriberService.takeAttachment` | subscriber | `src/modules/orders/order-subscriber.service.ts:187` | yes |
| `OrderSubscriberService.queueAttachment` | subscriber | `src/modules/orders/order-subscriber.service.ts:224` | yes |
| `StoreAttachmentRunner.run` | job runner | `src/modules/attachments/store-attachment.runner.ts:43` | yes |
| `AttachmentReplacePolicy.decide` | rule | `src/modules/attachments/attachment-replace-policy.ts:30` | yes |
| `AttachmentsService.storeForOrder` | service | `src/modules/attachments/attachments.service.ts:196` | yes |
| `OrderAnswers.answer` | service | `src/modules/orders/order-answers.ts:105` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "keeps a caption a person wrote and replaces a generated one, as generated_only says" | step 3, A3, RN-017 | `tests/integration/orders.spec.ts:253` |
| "stores when nothing is there, refuses an existing one with never and answers an invalid attachment at once" | main flow, A1, A3 | `tests/integration/orders.spec.ts:283` |
| "acts as the key that signed the order and writes it in the audit log" | step 3 | `tests/integration/orders.spec.ts:302` |
| "answers an order whose job ran out of attempts, once" | A6, RN-018 | `tests/integration/worker.spec.ts:238` |
| "turns replace into write conditions or a refusal" | step 3, RN-017 | `tests/unit/orders.spec.ts:35` |
| "validates the orders and tells an invalid attachment from an order that cannot be answered" | A1, A2 | `tests/unit/orders.spec.ts:115` |
