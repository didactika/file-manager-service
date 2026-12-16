---
id: UC-011
name: orderAttachment
title: Order an attachment through the bus
status: draft
origin: code
sourceOfTruth: code
---

# UC-011 Order an attachment through the bus — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/orderAttachment/README.md) | [Analysis](../../../analysis/use-cases/orderAttachment/README.md) | **Design** | [Implementation](../../../implementation/use-cases/orderAttachment/README.md) | [Tests](../../../implementation/use-cases/orderAttachment/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/orderAttachment/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `OrderSubscriberService.takeAttachment`, `queueAttachment` | subscriber | `src/modules/orders/order-subscriber.service.ts` |
| `StoreAttachmentRunner` | job runner | `src/modules/attachments/store-attachment.runner.ts` |
| `AttachmentReplacePolicy.decide` | rule | `src/modules/attachments/attachment-replace-policy.ts` |
| `AttachmentsService.current`, `storeForOrder` | service | `src/modules/attachments/attachments.service.ts` |
| `OrderAnswers` | service | `src/modules/orders/order-answers.ts` |
| `StoreAttachmentOrderSchema`, `StoreAttachmentAddressSchema` | schema | `src/modules/orders/order.schemas.ts` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| Order `<EVENT_NAMESPACE>.store_attachment` | `uuid`, `fired_at`, `request`, `requester`, `file.uuid`, `attachment`, `replace` | one job | acknowledged without answer when untrusted or invalid |
| Answer `attachment_stored` | the order | `file`, `attachment` (with `sha256`), `request`, `requester` | none |
| Answer `attachment_refused` | the order | `request`, `requester`, `file`, `attachment`, `failure` (`reason_code`, `message`, `retryable`) | `invalid_attachment`, `exists`, `superseded`, `manual_exists`, `file_not_found`, `retries_exhausted` |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `resilientmq.inbox_events` | insert |
| `operations.process_queue` | insert `STORE_ATTACHMENT` |
| `file_manager.attachment` | read, upsert |
| `resilientmq.outbox_events` | read (is it answered?), insert the answer |
| `operations.audit_log` | insert |
