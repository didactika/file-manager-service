---
id: UC-020
name: orderGrantRevocation
title: Order the revocation of read grants through the bus
actor: OrderingService
package: Orders
status: draft
origin: code
sourceOfTruth: code
requirement: RF-017
entryPoints: "{namespace}.revoke_read_grant, REVOKE_READ_GRANT"
includes: 
extends: 
---

# UC-020 Order the revocation of read grants through the bus

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/orderGrantRevocation/README.md) | [Design](../../../design/use-cases/orderGrantRevocation/README.md) | [Implementation](../../../implementation/use-cases/orderGrantRevocation/README.md) | [Tests](../../../implementation/use-cases/orderGrantRevocation/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Ordering service |
| Package | Orders |
| Goal | End the read grants an earlier order obtained, as soon as they are no longer needed. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-017 |
| Domain entities | Order, ReadGrant, Job, Event |

## Context

A service that received grants through the bus holds no key of the API to revoke them. It names up to 100 grants in one order. Only the grants issued to its own orders, signed by the same key, can be revoked this way.

## Preconditions

- The publisher of the service runs, and the subscriber reads `ORDER_QUEUE`, bound with the routing key `<EVENT_NAMESPACE>.revoke_read_grant`.
- When `EVENT_SIGNATURE_CHECK` is `require`, the order is signed by a key allowed to sign this type.

## Postconditions

- Success: the named grants of the requester stop working and the order has one answer: `read_grant_revoked`, or `read_grant_revocation_refused`.
- Failure: an order that is not trustworthy, or does not name its request and requester, is acknowledged and logged with no answer.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Publishes `<EVENT_NAMESPACE>.revoke_read_grant` with `request`, `requester` and `grant`, or up to 100 `grants`. | The subscriber checks the signature and validates the order. |
| 2 |  | Stores it through the inbox and queues one `REVOKE_READ_GRANT` job. |
| 3 |  | In one transaction the worker revokes the grants issued to that requester and signer in libraries it reaches, keeping when each was first revoked, and writes `read_grant_revoked` with the ones revoked and the ones not found. |
| 4 | Receives `read_grant_revoked`. |  |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 1 | The order does not follow its schema but names its request and requester. | Answers `read_grant_revocation_refused` with `invalid_order`. | End |
| A2 | 3 | No grant named was issued to the requester. | Writes `read_grant_revocation_refused` with `grant_not_found`. | End |
| A3 | 3 | The job runs out of attempts. | Writes `read_grant_revocation_refused` with `retries_exhausted`. | End |

## Business rules

| ID | Rule |
| --- | --- |
| RN-016 | An order is run and answered once, however often it is delivered or its job runs. |
| RN-018 | A job that runs out of attempts answers its order with `retries_exhausted`. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
