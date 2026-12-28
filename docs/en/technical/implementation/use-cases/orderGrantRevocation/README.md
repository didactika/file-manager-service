---
id: UC-020
name: orderGrantRevocation
title: Order the revocation of read grants through the bus
status: draft
origin: code
sourceOfTruth: code
---

# UC-020 Order the revocation of read grants through the bus — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/orderGrantRevocation/README.md) | [Analysis](../../../analysis/use-cases/orderGrantRevocation/README.md) | [Design](../../../design/use-cases/orderGrantRevocation/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/orderGrantRevocation/README.md#tests) |

Design: [README](../../../design/use-cases/orderGrantRevocation/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `OrderSubscriberService` | subscriber | `src/modules/orders/order-subscriber.service.ts:44` | yes |
| `RevokeReadGrantRunner` | job runner | `src/modules/grants/revoke-read-grant.runner.ts:26` | yes |
| `GrantsService.revokeOwned` | service | `src/modules/grants/grants.service.ts:196` | yes |
| `OrderAnswers.answer` | service | `src/modules/orders/order-answers.ts:110` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "revokes with revoke_read_grant only the grants an order of the same requester, signed alike, was issued, once, and keeps when each was first revoked" | steps 1–4 | `tests/integration/orders.spec.ts:539` |
| "refuses a revoke_read_grant that names nothing it may revoke with grant_not_found, and one that does not follow its schema with invalid_order" | A1, A2 | `tests/integration/orders.spec.ts:607` |
