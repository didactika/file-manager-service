---
id: UC-011
name: orderAttachment
title: Order an attachment through the bus
status: draft
origin: code
sourceOfTruth: code
---

# UC-011 Order an attachment through the bus — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/orderAttachment/README.md) | **Analysis** | [Design](../../../design/use-cases/orderAttachment/README.md) | [Implementation](../../../implementation/use-cases/orderAttachment/README.md) | [Tests](../../../implementation/use-cases/orderAttachment/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/orderAttachment/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| Order intake | boundary | Reads the order, checks it, answers an invalid attachment at once, stores and queues the rest. |
| Worker | control | Runs the job of the order. |
| Replace policy | control | Turns `replace` and the attachment there now into write conditions or a refusal. |
| Attachment manager | control | Writes under the conditions and saves the sheet with the answer. |
| Order answers | control | Writes the one answer of the order. |
| Order, Attachment, Event | entity | The order, the attachment and the answer. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

The check and the write are one decision: the policy is expressed as the conditions of the API, so a person who changes the attachment between the two makes the write fail instead of being overwritten. The answer `attachment_stored` is written even when nothing changed, because it is the answer.
