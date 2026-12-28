---
id: UC-019
name: orderAttachmentContent
title: Order the content of an attachment through the bus
status: draft
origin: code
sourceOfTruth: code
---

# UC-019 Order the content of an attachment through the bus — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/orderAttachmentContent/README.md) | **Analysis** | [Design](../../../design/use-cases/orderAttachmentContent/README.md) | [Implementation](../../../implementation/use-cases/orderAttachmentContent/README.md) | [Tests](../../../implementation/use-cases/orderAttachmentContent/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/orderAttachmentContent/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| OrderConsumer | boundary | Takes the order from the bus and checks it. |
| OrderController | control | Runs the order once and writes its answer. |
| AttachmentController | control | Chooses the attachment and reads its content. |
| ProviderGateway | control | Reads the content at the provider. |
| EventOutbox | control | Keeps the answer until it is published. |
| Order, Job, Attachment, Event | entity | The order, its job, the sheet and the answer. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

By language, the same tag is preferred whatever its case, then the same primary subtag, and the first by key.
