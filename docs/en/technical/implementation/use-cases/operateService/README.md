---
id: UC-009
name: operateService
title: Operate the service
status: draft
origin: code
sourceOfTruth: code
---

# UC-009 Operate the service — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/operateService/README.md) | [Analysis](../../../analysis/use-cases/operateService/README.md) | [Design](../../../design/use-cases/operateService/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/operateService/README.md#tests) |

Design: [README](../../../design/use-cases/operateService/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `OperationsController` | controller | `src/modules/operations/operations.controller.ts:10` | yes |
| `OperationsService.queue` | service | `src/modules/operations/operations.service.ts:24` | yes |
| `OperationsService.metrics` | service | `src/modules/operations/operations.service.ts:51` | yes |
| `FileManagerWorker.saveResult` | worker | `src/modules/worker/file-manager.worker.ts:102` | yes |
| `FileManagerWorker.onIdle` | worker | `src/modules/worker/file-manager.worker.ts:159` | yes |
| `RetentionRunner.run` | job runner | `src/modules/worker/runners/retention.runner.ts:29` | yes |
| `AuthGuard.canActivate` | guard | `src/modules/auth/auth.guard.ts:35` | yes |
| `RetryBackoffUtils` | utility | `src/shared/utils/retry-backoff.utils.ts` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "answers health without credentials and the queue only with its scope" | steps 1 and 2, A1 | `tests/integration/api-flow.spec.ts:458` |
| "writes every refusal to the audit log" | A1 | `tests/integration/api-flow.spec.ts:466` |
| "refuses a request without a credential and one with a wrong key" | A1 | `tests/integration/api-flow.spec.ts:49` |
| "answers 403 when the key lacks the scope of the route" | A1 | `tests/integration/api-flow.spec.ts:54` |
| "publishes notification_generated when a job ends in FAILED, and closes its task" | step 4, RN-018 | `tests/integration/worker.spec.ts:210` |
| "gives up on a job that keeps asking to be tried again once it reaches the attempt ceiling" | A2 | `tests/integration/worker.spec.ts:224` |
| "removes what passed its retention, in every target" | step 5, RN-021 | `tests/integration/worker.spec.ts:187` |
