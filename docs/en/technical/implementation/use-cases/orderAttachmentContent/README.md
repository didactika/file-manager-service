---
id: UC-019
name: orderAttachmentContent
title: Order the content of an attachment through the bus
status: draft
origin: code
sourceOfTruth: code
---

# UC-019 Order the content of an attachment through the bus — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/orderAttachmentContent/README.md) | [Analysis](../../../analysis/use-cases/orderAttachmentContent/README.md) | [Design](../../../design/use-cases/orderAttachmentContent/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/orderAttachmentContent/README.md#tests) |

Design: [README](../../../design/use-cases/orderAttachmentContent/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `OrderSubscriberService` | subscriber | `src/modules/orders/order-subscriber.service.ts:44` | yes |
| `ReadAttachmentRunner` | job runner | `src/modules/attachments/read-attachment.runner.ts:31` | yes |
| `AttachmentChoice.of` | policy | `src/modules/attachments/attachment-choice.ts:22` | yes |
| `OrderAnswers.answer` | service | `src/modules/orders/order-answers.ts:110` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "reads the caption a person wrote, named by its language or by its key, and answers once with its sheet and its content" | steps 1–5 | `tests/integration/orders.spec.ts:318` |
| "refuses a read_attachment that names no attachment, or names it both by its key and by its language, with invalid_order" | A1 | `tests/integration/orders.spec.ts:515` |
| "refuses an attachment larger than 1 MiB, one whose answer would not fit in a message, one that is not text, and a file that is not there" | A2, A3 | `tests/integration/orders.spec.ts:448` |
| "tries again when the provider cannot give the content, and answers once it can" | A4 | `tests/integration/orders.spec.ts:488` |
| "answers a read_attachment whose job ran out of attempts with what the order named, once" | A4, RN-018 | `tests/integration/worker.spec.ts:253` |
