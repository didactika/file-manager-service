---
id: UC-017
name: createFolder
title: Create a folder
status: draft
origin: code
sourceOfTruth: code
---

# UC-017 Create a folder — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/createFolder/README.md) | **Analysis** | [Design](../../../design/use-cases/createFolder/README.md) | [Implementation](../../../implementation/use-cases/createFolder/README.md) | [Tests](../../../implementation/use-cases/createFolder/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/createFolder/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| FoldersApi | boundary | Receives the folder routes. |
| AccessGuard | control | Checks the scope of the route and the libraries the identity may see. |
| FolderController | control | Creates the folder. |
| Folder, Library | entity | The grouping and its library. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

A file that names a new folder creates it too.
