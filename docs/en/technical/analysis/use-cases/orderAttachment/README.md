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
| OrderConsumer | boundary | Takes the order from the bus and checks it. |
| JobController | control | Claims the jobs of the queue, runs and retries them. |
| OrderController | control | Runs the order once and writes its answer. |
| AttachmentController | control | Decides from `replace` and writes the attachment. |
| ProviderGateway | control | Speaks to the provider through its module. |
| EventOutbox | control | Writes each event in the transaction of its change. |
| Order, Job, Attachment, Event | entity | The order, its job, the sheet and the answer. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

The check and the write are one decision: the policy is expressed as the conditions of the API, so a person who changes the attachment between the two makes the write fail instead of being overwritten. The answer `attachment_stored` is written even when nothing changed, because it is the answer.
