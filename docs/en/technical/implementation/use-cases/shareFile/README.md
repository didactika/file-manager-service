---
id: UC-004
name: shareFile
title: Share a file with a read grant
status: draft
origin: code
sourceOfTruth: code
---

# UC-004 Share a file with a read grant — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/shareFile/README.md) | [Analysis](../../../analysis/use-cases/shareFile/README.md) | [Design](../../../design/use-cases/shareFile/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/shareFile/README.md#tests) |

Design: [README](../../../design/use-cases/shareFile/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `GrantsController.create` | controller | `src/modules/grants/grants.controller.ts:31` | yes |
| `GrantsController.revoke` | controller | `src/modules/grants/grants.controller.ts:57` | yes |
| `GrantsService.create` | service | `src/modules/grants/grants.service.ts:70` | yes |
| `GrantsService.issue` | service | `src/modules/grants/grants.service.ts:141` | yes |
| `GrantsService.revoke` | service | `src/modules/grants/grants.service.ts:167` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "gives a read grant that works for its uses and then answers 410" | main flow, RN-008 | `tests/integration/api-flow.spec.ts:342` |
| "stops a revoked grant at once" | step 6 | `tests/integration/api-flow.spec.ts:375` |
| "encodes, describes, offers renditions and signs reading addresses" | step 2 | `tests/providers/bunny.spec.ts:94` |
| "answers every operation as the contract describes" | contracts | `tests/contract/openapi.spec.ts:56` |
