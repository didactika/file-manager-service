---
id: UC-019
name: orderAttachmentContent
title: Order the content of an attachment through the bus
actor: OrderingService
package: Orders
status: draft
origin: code
sourceOfTruth: code
requirement: RF-016
entryPoints: "{namespace}.read_attachment, READ_ATTACHMENT"
includes: 
extends: 
---

# UC-019 Order the content of an attachment through the bus

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/orderAttachmentContent/README.md) | [Design](../../../design/use-cases/orderAttachmentContent/README.md) | [Implementation](../../../implementation/use-cases/orderAttachmentContent/README.md) | [Tests](../../../implementation/use-cases/orderAttachmentContent/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Ordering service |
| Package | Orders |
| Goal | Obtain the text of an attachment, such as a caption, by sending a message. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-016 |
| Domain entities | Order, Attachment, File, Job, Event |

## Context

A service that works from the bus, for example one that translates a caption a person wrote, needs its content. It holds no key of the API: it publishes an order and receives the content in the answer.

## Preconditions

- The publisher of the service runs, and the subscriber reads `ORDER_QUEUE`, bound with the routing key `<EVENT_NAMESPACE>.read_attachment`.
- When `EVENT_SIGNATURE_CHECK` is `require`, the order is signed by a key allowed to sign this type.

## Postconditions

- Success: the order has exactly one answer: `attachment_read`, with the sheet and the content, or `attachment_read_refused` with `reason_code`.
- Failure: an order that is not trustworthy, or does not name its request, requester and file, is acknowledged and logged with no answer.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Publishes `<EVENT_NAMESPACE>.read_attachment` with `request`, `requester`, the file and the attachment: its kind and either its key or its language, and optionally its origin. | The subscriber checks the signature and validates the order against its schema. |
| 2 |  | Stores it through the inbox and queues one `READ_ATTACHMENT` job. |
| 3 |  | The worker checks that the order has no answer yet, chooses the attachment and reads its content at the provider. |
| 4 |  | Writes `attachment_read` with the sheet and the content as text, under a `uuid` derived from the order. |
| 5 | Receives `attachment_read`. |  |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 1 | The order does not follow its schema but names its request, requester and file. | Answers `attachment_read_refused` with `invalid_order`. | End |
| A2 | 3 | The file or the attachment is not there. | Writes `attachment_read_refused` with `file_not_found` or `attachment_not_found`. | End |
| A3 | 3 | The content is over 1 MiB, does not fit in one message, or is not text in UTF-8. | Writes `attachment_read_refused` with `attachment_too_large` or `attachment_not_text`. | End |
| A4 | 3 | The provider cannot give the content now. | The queue tries the job again; when it runs out of attempts, writes `attachment_read_refused` with `retries_exhausted`. | Step 3 |

## Business rules

| ID | Rule |
| --- | --- |
| RN-016 | An order is run and answered once, however often it is delivered or its job runs. |
| RN-018 | A job that runs out of attempts answers its order with `retries_exhausted`. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
