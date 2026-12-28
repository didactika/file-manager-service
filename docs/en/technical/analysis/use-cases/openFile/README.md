---
id: UC-012
name: openFile
title: Read a file
status: draft
origin: code
sourceOfTruth: code
---

# UC-012 Read a file — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/openFile/README.md) | **Analysis** | [Design](../../../design/use-cases/openFile/README.md) | [Implementation](../../../implementation/use-cases/openFile/README.md) | [Tests](../../../implementation/use-cases/openFile/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/openFile/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| FilesApi | boundary | Receives the read routes. |
| AccessGuard | control | Checks the scope of the route and the libraries the identity may see. |
| FileController | control | Finds the files the identity may see. |
| ProviderGateway | control | Tells the renditions of a file. |
| File, Attachment, DeletionMark | entity | The record, its attachments and the memory of a deletion. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

Reading several files never fails for one of them: the ones not found are listed apart.
