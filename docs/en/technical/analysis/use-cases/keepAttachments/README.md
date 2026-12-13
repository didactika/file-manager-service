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
| HTTP API | boundary | Receives the routes of attachments and their conditions. |
| Access guard | control | Checks `files:read` or `attachments:write` and the libraries the identity may see. |
| Attachment manager | control | Checks conditions and sizes, writes at the provider and saves the sheets with their facts. |
| Provider gateway | control | Writes, reads and deletes the content of attachments. |
| Attachment, Event | entity | The sheet of the attachment and the facts. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

The content is written at the provider before the transaction that saves the sheets, so a sheet never points to content that is not there. Writing the same content again with the same origin and language saves the sheet but publishes nothing.
