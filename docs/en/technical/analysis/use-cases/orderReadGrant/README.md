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
| Order intake | boundary | Reads the orders from the bus, checks signatures and schemas, stores them and queues one job. |
| Worker | control | Runs the job of the order. |
| Grant manager | control | Checks the file and the rendition and issues the grant. |
| Order answers | control | Derives the `uuid` of the answer and writes it once. |
| Field sealer | control | Seals the address for the requester. |
| Order, Read grant, Event | entity | The order, the grant issued and the answer. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

The identity of an order sees every library and holds `files:read`, `grants:create` and `attachments:write`: the bus is the boundary that was checked. Because the `uuid` of the answer is derived from the order, the outbox itself refuses a second answer.
