---
id: UC-009
name: operateService
title: Operate the service
actor: Operator
package: Operations
status: draft
origin: code
sourceOfTruth: code
requirement: RF-012
entryPoints: main.api, main.worker, main.publisher, main.subscriber, GET /v1/openapi.json, GET /v1/openapi.yaml, GET /v1/asyncapi.json, GET /v1/asyncapi.yaml, GET /v1/operations/queue, GET /v1/operations/metrics, GET /health/live, GET /health/ready, RETENTION_CLEANUP
includes: 
extends: 
---

# UC-009 Operate the service

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/operateService/README.md) | [Design](../../../design/use-cases/operateService/README.md) | [Implementation](../../../implementation/use-cases/operateService/README.md) | [Tests](../../../implementation/use-cases/operateService/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Operator |
| Package | Operations |
| Goal | Watch the health, the queue and the figures of the service, learn of jobs that failed, and keep the database from growing without end. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-012 |
| Domain entities | Job, Task, AuditEntry, Event |

## Context

Whoever runs the service needs to know that it is up, whether background work is piling up, how the providers answer and whether grants are refused, without opening the database. Work that fails for good must reach someone, and operational records must not grow for ever.

## Preconditions

- The health routes need no credential; the queue and the metrics need the scope `operations:read`.

## Postconditions

- Success: the operator sees the health, the queue by type and the figures of the last hour; every job that ends `FAILED` is announced with `notification_generated`; records past their retention are deleted.
- Failure: a request without the scope is refused and written in the audit log.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Checks that a process is up (`GET /health/live`) and that it can serve (`GET /health/ready`). | Answers `200`; `ready` answers `503` when the database does not answer. |
| 2 | Reads the queue by job type (`GET /v1/operations/queue`). | Answers, per type, the jobs pending, processing, retrying and failed, and how long the oldest pending one has waited. |
| 3 | Reads the figures of the last hour (`GET /v1/operations/metrics`), in JSON or, with `Accept: text/plain`, in the text format of Prometheus. | Answers messages published, consumed, retried, dead-lettered and reconnections; the queue; calls per provider with failures and average duration; grants created, used and refused. |
| 4 | Receives `notification_generated` on the bus. | Writes it when a job ends `FAILED`, in the transaction that records the failure, and in the same transaction closes its task as failed and answers its order with `retries_exhausted`. |
| 5 |  | Once per `RETENTION_INTERVAL_MS`, the worker queues one retention job per target, and each one deletes in batches of 5,000 what passed its retention. |
| 6 | Reads the contracts of the API and of the messages (`GET /v1/openapi.json`, `openapi.yaml`, `asyncapi.json`, `asyncapi.yaml`), with `files:read`. | Answers the documents of the running version. |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 2, 3 | The call has no valid credential, or lacks `operations:read`. | Answers `401` or `403` and writes the refusal in the audit log. | End |
| A2 | 4 | A job asks to be tried again. | Spends an attempt and comes back after a random wait of up to 2, 4, 8 … seconds, at most 15 minutes; waiting for the provider spends no attempt, up to 400 waits. | Step 4 |
| A3 | 4 | A worker stops while it holds a job. | Its lease is taken back after ten times `WORKER_POLL_MAX_MS`, at least five minutes, and another worker runs the job. | Step 4 |

## Business rules

| ID | Rule |
| --- | --- |
| RN-018 | A job that runs out of attempts ends `FAILED`, publishes `notification_generated`, closes its task and answers its order. |
| RN-019 | The same job is not queued twice while one is unfinished. |
| RN-021 | Operational records are deleted when their retention passes. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
