---
id: UC-016
name: openFolders
title: List the folders
status: draft
origin: code
sourceOfTruth: code
---

# UC-016 List the folders — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/openFolders/README.md) | **Analysis** | [Design](../../../design/use-cases/openFolders/README.md) | [Implementation](../../../implementation/use-cases/openFolders/README.md) | [Tests](../../../implementation/use-cases/openFolders/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/openFolders/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| FoldersApi | boundary | Receives the folder routes. |
| AccessGuard | control | Checks the scope of the route and the libraries the identity may see. |
| FolderController | control | Lists the folders of a library. |
| Folder, File, Library | entity | The groupings and what they hold. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

A folder exists when it was created or when a file is in it.
