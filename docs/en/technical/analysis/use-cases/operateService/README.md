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
| OperationsApi | boundary | Receives the health, queue and metrics routes. |
| AccessGuard | control | Checks the key or token, the scope of the route and the libraries the identity may see. |
| JobController | control | Reads the queue, closes what failed and sweeps what passed its retention. |
| EventOutbox | control | Writes each event in the transaction of its change. |
| Job, Task, Event, AuditEntry | entity | The work, its ending and what is told and kept. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

The figures are read from the tables the service already keeps; nothing is counted twice. A refused redemption leaves no trace on its grant, so its audit line is what the metrics count.
