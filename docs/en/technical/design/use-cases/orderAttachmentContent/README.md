---
id: UC-019
name: orderAttachmentContent
title: Order the content of an attachment through the bus
status: draft
origin: code
sourceOfTruth: code
---

# UC-019 Order the content of an attachment through the bus — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/orderAttachmentContent/README.md) | [Analysis](../../../analysis/use-cases/orderAttachmentContent/README.md) | **Design** | [Implementation](../../../implementation/use-cases/orderAttachmentContent/README.md) | [Tests](../../../implementation/use-cases/orderAttachmentContent/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/orderAttachmentContent/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `OrderSubscriberService` | subscriber | `src/modules/orders/order-subscriber.service.ts` |
| `ReadAttachmentRunner` | job runner | `src/modules/attachments/read-attachment.runner.ts` |
| `AttachmentChoice` | policy | `src/modules/attachments/attachment-choice.ts` |
| `AttachmentsService.stored`, `read` | service | `src/modules/attachments/attachments.service.ts` |
| `OrderAnswers` | service | `src/modules/orders/order-answers.ts` |
| `ReadAttachmentOrderSchema` | schema | `src/modules/orders/order.schemas.ts` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `<EVENT_NAMESPACE>.read_attachment` | `request`, `requester`, `file`, `attachment` | `attachment_read` | `attachment_read_refused` |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `resilientmq.inbox_events` | insert |
| `operations.process_queue` | insert `READ_ATTACHMENT` |
| `file_manager.file`, `attachment` | read |
| `operations.order_answer`, `resilientmq.outbox_events` | insert the answer |
