---
id: UC-006
name: keepAttachments
title: Keep attachments of a file
status: draft
origin: code
sourceOfTruth: code
---

# UC-006 Keep attachments of a file — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/keepAttachments/README.md) | **Analysis** | [Design](../../../design/use-cases/keepAttachments/README.md) | [Implementation](../../../implementation/use-cases/keepAttachments/README.md) | [Tests](../../../implementation/use-cases/keepAttachments/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/keepAttachments/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| AttachmentsApi | boundary | Receives the attachment routes. |
| AccessGuard | control | Checks the key or token, the scope of the route and the libraries the identity may see. |
| AttachmentController | control | Writes attachments under their conditions and saves their sheets. |
| ProviderGateway | control | Speaks to the provider through its module. |
| EventOutbox | control | Writes each event in the transaction of its change. |
| File, Attachment, Event | entity | The file, the sheet and what is told. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

The content is written at the provider before the transaction that saves the sheets, so a sheet never points to content that is not there. Writing the same content again with the same origin and language saves the sheet but publishes nothing.
