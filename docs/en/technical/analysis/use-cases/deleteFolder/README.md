---
id: UC-018
name: deleteFolder
title: Delete a folder
status: draft
origin: code
sourceOfTruth: code
---

# UC-018 Delete a folder — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/deleteFolder/README.md) | **Analysis** | [Design](../../../design/use-cases/deleteFolder/README.md) | [Implementation](../../../implementation/use-cases/deleteFolder/README.md) | [Tests](../../../implementation/use-cases/deleteFolder/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/deleteFolder/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| FoldersApi | boundary | Receives the folder routes. |
| AccessGuard | control | Checks the scope of the route and the libraries the identity may see. |
| FolderController | control | Deletes empty folders. |
| Folder, File, Library | entity | The grouping and what would keep it. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

The check counts the files of the whole subtree.
