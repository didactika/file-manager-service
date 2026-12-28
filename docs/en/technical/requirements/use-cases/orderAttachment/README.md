---
id: UC-011
name: orderAttachment
title: Order an attachment through the bus
actor: OrderingService
package: Orders
status: draft
origin: code
sourceOfTruth: code
requirement: RF-014
entryPoints: "{namespace}.store_attachment, STORE_ATTACHMENT"
includes: 
extends: 
---

# UC-011 Order an attachment through the bus

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/orderAttachment/README.md) | [Design](../../../design/use-cases/orderAttachment/README.md) | [Implementation](../../../implementation/use-cases/orderAttachment/README.md) | [Tests](../../../implementation/use-cases/orderAttachment/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Ordering service |
| Package | Orders |
| Goal | Store an attachment of a file by sending a message, without replacing what a person wrote unless the order says so. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-014 |
| Domain entities | Order, Attachment, File, Job, Event |

## Context

A service that produces attachments, such as captions or thumbnails that a program generates, sends them through the bus. A person may have written or corrected the same attachment meanwhile, so the order says what to do with an attachment that is already there: replace it always, only when it was generated, or never.

## Preconditions

- The subscriber reads `ORDER_QUEUE`, bound with the routing key `<EVENT_NAMESPACE>.store_attachment`.
- When `EVENT_SIGNATURE_CHECK` is `require`, the order is signed by a key allowed to sign this type.

## Postconditions

- Success: the order has exactly one answer: `attachment_stored`, with `request` and `requester`, written with the sheet in the same transaction, or `attachment_refused` with `reason_code` and `retryable`.
- Failure: an order that is not trustworthy, or whose request, requester, file or attachment names are not valid, is acknowledged and logged with no answer.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Publishes `<EVENT_NAMESPACE>.store_attachment` with `request`, `requester`, the file, the attachment (kind, key, media type, content, encoding, label, language, origin) and `replace` (`always`, `generated_only` or `never`). | The subscriber checks the signature and validates the order against its schema. |
| 2 |  | Stores it through the inbox and queues one `STORE_ATTACHMENT` job, identified by the `uuid` of the order, with priority 50. |
| 3 |  | The worker checks that the order has no answer yet, reads the attachment stored now and decides from `replace`: write without condition (`always`), with `If-None-Match: *` when there is none, or with `If-Match` and its fingerprint when the one there was generated (`generated_only`). |
| 4 |  | Writes the content at the provider and, in one transaction, saves the sheet and writes `attachment_stored` with `request` and `requester` under a `uuid` derived from the order. |
| 5 | Receives `attachment_stored`. |  |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 1 | Only the attachment of the order is not valid; its request, requester, file and attachment names are. | The subscriber answers at once with `attachment_refused` and `invalid_attachment`. | End |
| A2 | 1 | The order is untrusted, or does not name its request, requester and file. | Acknowledges and logs it, with no answer. An order that names them and is invalid outside its attachment is answered `attachment_refused` with `invalid_order`. | End |
| A3 | 3 | `replace` is `never` and one exists, or `generated_only` and a person wrote the one there. | Writes `attachment_refused` with `exists` or `manual_exists`. | End |
| A3b | 3 | The attachment holds a write asked for after the order, by `fired_at` (another order or the API). | Writes `attachment_refused` with `superseded`, whatever `replace` says. | End |
| A4 | 4 | Someone changes the attachment between the decision and the write. | The write is refused by its condition and the decision is made again on what is there now, up to three times; then the queue tries the job again. | Step 3 |
| A5 | 3 | The file does not exist, or the API refuses the attachment (size, kind). | Writes `attachment_refused` with `file_not_found` or `invalid_attachment`. | End |
| A6 | 4 | The provider cannot store it now. | The queue tries the job again; when it runs out of attempts, writes `attachment_refused` with `retries_exhausted`. | End |

## Business rules

| ID | Rule |
| --- | --- |
| RN-011 | A write with a condition happens only when the condition holds; an attachment is at most 5 MiB. |
| RN-016 | An order is run and answered once, however often it is delivered or its job runs. |
| RN-017 | An order with `generated_only` never replaces an attachment written by a person, even one written while the order runs. |
| RN-018 | A job that runs out of attempts answers its order with `retries_exhausted`. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
