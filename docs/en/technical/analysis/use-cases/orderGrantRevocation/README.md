---
id: UC-020
name: orderGrantRevocation
title: Order the revocation of read grants through the bus
status: draft
origin: code
sourceOfTruth: code
---

# UC-020 Order the revocation of read grants through the bus — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/orderGrantRevocation/README.md) | **Analysis** | [Design](../../../design/use-cases/orderGrantRevocation/README.md) | [Implementation](../../../implementation/use-cases/orderGrantRevocation/README.md) | [Tests](../../../implementation/use-cases/orderGrantRevocation/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/orderGrantRevocation/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| OrderConsumer | boundary | Takes the order from the bus and checks it. |
| OrderController | control | Runs the order once and writes its answer. |
| ReadGrantController | control | Revokes the grants of the requester. |
| EventOutbox | control | Keeps the answer until it is published. |
| Order, Job, ReadGrant, Event | entity | The order, its job, the grants and the answer. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

A grant another requester was issued is reported as not found, as if it did not exist.
