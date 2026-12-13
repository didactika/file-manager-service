---
id: UC-009
name: operateService
title: Operate the service
status: draft
origin: code
sourceOfTruth: code
---

# UC-009 Operate the service — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/operateService/README.md) | [Analysis](../../../analysis/use-cases/operateService/README.md) | **Design** | [Implementation](../../../implementation/use-cases/operateService/README.md) | [Tests](../../../implementation/use-cases/operateService/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/operateService/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `OperationsController` | controller | `src/modules/operations/operations.controller.ts` |
| `OperationsService.queue`, `metrics`, `prometheus`, `databaseReady` | service | `src/modules/operations/operations.service.ts` |
| `FileManagerWorker.saveResult`, `answerExhausted`, `onIdle` | worker | `src/modules/worker/file-manager.worker.ts` |
| `BaseWorker`, `RoutedWorker` | worker | `src/modules/queue/` |
| `RetentionRunner` | job runner | `src/modules/worker/runners/retention.runner.ts` |
| `AuthGuard`, `AuditService` | guard, service | `src/modules/auth/auth.guard.ts`, `src/modules/audit/audit.service.ts` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `GET /health/live`, `GET /health/ready` | none | `200` with `status`; `ready` adds `checks.database` | `503` when the database does not answer |
| `GET /v1/operations/queue` | none | `200` with `types` | `401`, `403` |
| `GET /v1/operations/metrics` | `Accept` | `200` in JSON or Prometheus text | `401`, `403` |
| Event `notification_generated` | `kind: file_manager_job_failed`, `severity: error`, the job type, the file or task, `retries_exhausted`, the attempts | one row in the outbox | none |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `operations.process_queue` | read, update, delete past retention |
| `operations.webservice_log` | read, delete past retention |
| `operations.audit_log` | read, insert, delete past retention |
| `operations.deleted_record` | delete past retention |
| `file_manager.task`, `access_grant`, `upload` | read, delete past retention |
| `resilientmq.outbox_events`, `inbox_events`, `metric_events` | read, insert, delete past retention |
