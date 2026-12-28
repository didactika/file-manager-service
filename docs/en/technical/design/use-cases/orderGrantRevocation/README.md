---
id: UC-020
name: orderGrantRevocation
title: Order the revocation of read grants through the bus
status: draft
origin: code
sourceOfTruth: code
---

# UC-020 Order the revocation of read grants through the bus — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/orderGrantRevocation/README.md) | [Analysis](../../../analysis/use-cases/orderGrantRevocation/README.md) | **Design** | [Implementation](../../../implementation/use-cases/orderGrantRevocation/README.md) | [Tests](../../../implementation/use-cases/orderGrantRevocation/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/orderGrantRevocation/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `OrderSubscriberService` | subscriber | `src/modules/orders/order-subscriber.service.ts` |
| `RevokeReadGrantRunner` | job runner | `src/modules/grants/revoke-read-grant.runner.ts` |
| `GrantsService.revokeOwned` | service | `src/modules/grants/grants.service.ts` |
| `OrderAnswers` | service | `src/modules/orders/order-answers.ts` |
| `RevokeReadGrantOrderSchema` | schema | `src/modules/orders/order.schemas.ts` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `<EVENT_NAMESPACE>.revoke_read_grant` | `request`, `requester`, `grant` or `grants` | `read_grant_revoked` | `read_grant_revocation_refused` |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `resilientmq.inbox_events` | insert |
| `operations.process_queue` | insert `REVOKE_READ_GRANT` |
| `file_manager.access_grant` | update `revoked_at` |
| `operations.order_answer`, `resilientmq.outbox_events` | insert the answer |
