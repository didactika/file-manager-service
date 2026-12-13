---
id: UC-009
name: operateService
title: Operate the service
status: draft
origin: code
sourceOfTruth: code
---

# UC-009 Operate the service — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/operateService/README.md) | **Analysis** | [Design](../../../design/use-cases/operateService/README.md) | [Implementation](../../../implementation/use-cases/operateService/README.md) | [Tests](../../../implementation/use-cases/operateService/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/operateService/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| HTTP API | boundary | Receives the routes of health, queue and metrics. |
| Access guard | control | Checks `operations:read` and writes every refusal. |
| Operations reader | control | Counts the queue, the provider calls, the grants and the figures of the messaging library. |
| Worker | control | Runs the jobs, records failures with their notice and queues retention. |
| Job, Task, Audit entry, Event | entity | The queue, the long work, the trace of refusals and the notices. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

The figures are read from the tables the service already keeps; nothing is counted twice. A refused redemption leaves no trace on its grant, so its audit line is what the metrics count.
