---
id: UC-003
name: openFiles
title: Find files
status: draft
origin: code
sourceOfTruth: code
---

# UC-003 Find files — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/openFiles/README.md) | **Analysis** | [Design](../../../design/use-cases/openFiles/README.md) | [Implementation](../../../implementation/use-cases/openFiles/README.md) | [Tests](../../../implementation/use-cases/openFiles/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/openFiles/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| FilesApi | boundary | Receives the list route. |
| AccessGuard | control | Checks the scope of the route and the libraries the identity may see. |
| FileController | control | Filters and pages the files of a library. |
| ProviderGateway | control | Tells the renditions that are no longer fresh. |
| File, Library, Attachment | entity | What is listed and where it is. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

The total counts every file that matches the filters, not only the page.
