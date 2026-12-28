---
id: UC-010
name: orderReadGrant
title: Order a read grant through the bus
actor: OrderingService
package: Orders
status: draft
origin: code
sourceOfTruth: code
requirement: RF-013
entryPoints: "{namespace}.issue_read_grant, ISSUE_READ_GRANT"
includes: 
extends: 
---

# UC-010 Order a read grant through the bus

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/orderReadGrant/README.md) | [Design](../../../design/use-cases/orderReadGrant/README.md) | [Implementation](../../../implementation/use-cases/orderReadGrant/README.md) | [Tests](../../../implementation/use-cases/orderReadGrant/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Ordering service |
| Package | Orders |
| Goal | Obtain a read grant for a file by sending a message, and receive one answer however often the message is delivered. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-013 |
| Domain entities | Order, ReadGrant, File, Rendition, Job, Event |

## Context

A service that processes files, for example one that needs the audio of a video, works from the message bus and holds no key of the API. It publishes an order and waits for the answer: the grant with an address it alone can open, or a refusal that says why and whether asking again may work.

## Preconditions

- The publisher of the service runs, and the subscriber reads `ORDER_QUEUE`, bound to `EVENT_EXCHANGE` with the routing key `<EVENT_NAMESPACE>.issue_read_grant`.
- When `EVENT_SIGNATURE_CHECK` is `require`, the order is signed by a key of `EVENT_TRUSTED_KEYS_FILE` allowed to sign this type.

## Postconditions

- Success: the order has exactly one answer: `read_grant_issued` with the grant and its address, sealed for the requester when its key is known, or `read_grant_refused` with `reason_code` and `retryable`; the grant and its answer are written in the same transaction.
- Failure: an order that is not trustworthy or does not follow its schema is acknowledged and logged, with no answer.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Publishes `<EVENT_NAMESPACE>.issue_read_grant` with `request`, its namespace as `requester`, the file, the rendition (or `audio`) and, optionally, `expires_in_seconds` and `max_uses`. | The subscriber checks the signature as `EVENT_SIGNATURE_CHECK` says, opens sealed fields and validates the order against its schema. |
| 2 |  | Stores it through the inbox by its message id and queues one `ISSUE_READ_GRANT` job, identified by the `uuid` of the order, with priority 50. |
| 3 |  | The worker checks that the order has no answer yet and finds the file with the identity of the order: `order:<signer>`, or `order:<requester>` when it was not signed. |
| 4 |  | For `audio`, chooses the lightest rendition with audio that can be read, reading one byte of each from the lightest; for another rendition, checks that the file has it. |
| 5 |  | In one transaction issues the grant with a `uuid` derived from the order and writes `read_grant_issued` under a `uuid` derived from the order, with `grant.url` sealed for the requester when `EVENT_RECIPIENT_KEYS_FILE` has its key. |
| 6 | Receives `read_grant_issued`, opens the sealed address and reads the file with it (UC-005). |  |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 1 | The signature is wrong, or missing when required, or the order does not name its request, requester and file. | Acknowledges and logs it, never retries it, and answers nothing. An order that names them and does not follow its schema otherwise is answered `read_grant_refused` with `invalid_order`. | End |
| A2 | 2 | Storing the order fails. | The order goes to `ORDER_RETRY_QUEUE` (`<ORDER_QUEUE>.retry` by default) and, after `ORDER_MAX_ATTEMPTS`, to `ORDER_DEAD_LETTER_QUEUE` (`<ORDER_QUEUE>.dead` by default). | End |
| A3 | 2 | The same order arrives again, or its job runs again. | The inbox does nothing twice, the job is not queued twice, and a job that finds the answer stops. | End |
| A4 | 3 | The file does not exist, or its content will not arrive (`failed` or `expired`). | Writes `read_grant_refused` with `file_not_found` or `file_not_available`. While the file is `pending_upload` or `processing`, the job waits and looks again every `ORDER_PENDING_RETRY_MS`. | End |
| A5 | 4 | No rendition has audio, or the rendition named does not exist. | Writes `read_grant_refused` with `no_audio` or `rendition_not_found`. | End |
| A6 | 4 | The provider cannot tell the renditions now. | The job is tried again by the queue. | Step 3 |
| A7 | 3 | The job runs out of attempts. | Writes `read_grant_refused` with `retries_exhausted` (`retryable: true`) when the order has no answer yet. | End |
| A8 | 4 | For `audio`, the provider lists a rendition it cannot serve now. | Passes over it and tries the next lightest; when none can be read, gives the lightest. | Step 5 |

## Business rules

| ID | Rule |
| --- | --- |
| RN-010 | A grant is issued only for an available file and a rendition the provider has. |
| RN-016 | An order is run and answered once, however often it is delivered or its job runs. |
| RN-018 | A job that runs out of attempts answers its order with `retries_exhausted`. |
| RN-022 | The address of a grant travels sealed for its requester when the service has the requester's key. |
| RN-023 | For `audio`, the lightest rendition with audio that the provider serves now is read; one that fails is passed over. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
