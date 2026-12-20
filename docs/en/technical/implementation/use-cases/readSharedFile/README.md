---
id: UC-005
name: readSharedFile
title: Read a file with a grant
status: draft
origin: code
sourceOfTruth: code
---

# UC-005 Read a file with a grant — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/readSharedFile/README.md) | [Analysis](../../../analysis/use-cases/readSharedFile/README.md) | [Design](../../../design/use-cases/readSharedFile/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/readSharedFile/README.md#tests) |

Design: [README](../../../design/use-cases/readSharedFile/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `GrantsController.redeem` | controller | `src/modules/grants/grants.controller.ts:98` | yes |
| `GrantsService.redeem` | service | `src/modules/grants/grants.service.ts:249` | yes |
| Conditional counter | SQL | `src/modules/grants/grants.service.ts:141` | yes |
| `OperationsService.metrics` (refused grants) | service | `src/modules/operations/operations.service.ts:71` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "gives a read grant that works for its uses and then answers 410" | main flow, A3 | `tests/integration/api-flow.spec.ts:342` |
| "stops a revoked grant at once" | A3 | `tests/integration/api-flow.spec.ts:375` |
| "signs addresses that serve the content, when it can" | step 3 | `tests/support/provider-harness.ts:136` |
| "encodes, describes, offers renditions and signs reading addresses" | step 3 | `tests/providers/bunny.spec.ts:94` |
