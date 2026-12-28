---
id: UC-010
name: orderReadGrant
title: Order a read grant through the bus
status: draft
origin: code
sourceOfTruth: code
---

# UC-010 Order a read grant through the bus — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/orderReadGrant/README.md) | **Analysis** | [Design](../../../design/use-cases/orderReadGrant/README.md) | [Implementation](../../../implementation/use-cases/orderReadGrant/README.md) | [Tests](../../../implementation/use-cases/orderReadGrant/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/orderReadGrant/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| OrderConsumer | boundary | Takes the order from the bus and checks it. |
| JobController | control | Claims the jobs of the queue, runs and retries them. |
| OrderController | control | Runs the order once and writes its answer. |
| ReadGrantController | control | Chooses the rendition and issues the grant. |
| EventOutbox | control | Writes each event in the transaction of its change. |
| Order, Job, File, ReadGrant, Event | entity | The order, its job, the grant and the answer. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

The identity of an order sees every library and holds `files:read`, `grants:create` and `attachments:write`: the bus is the boundary that was checked. Because the `uuid` of the answer is derived from the order, the outbox itself refuses a second answer.
