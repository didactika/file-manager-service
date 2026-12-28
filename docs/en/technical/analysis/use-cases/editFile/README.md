---
id: UC-013
name: editFile
title: Change a file
status: draft
origin: code
sourceOfTruth: code
---

# UC-013 Change a file — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/editFile/README.md) | **Analysis** | [Design](../../../design/use-cases/editFile/README.md) | [Implementation](../../../implementation/use-cases/editFile/README.md) | [Tests](../../../implementation/use-cases/editFile/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/editFile/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| FilesApi | boundary | Receives the change routes and the route of a task. |
| AccessGuard | control | Checks the scope of the route and the libraries the identity may see. |
| FileController | control | Changes files and turns large batches into tasks. |
| JobController | control | Runs the batch task in chunks. |
| EventOutbox | control | Writes `file_updated` with the change. |
| File, Folder, Task, Event | entity | The records, their grouping, the long work and the facts. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

Folders are paths: a file names its folder, and a folder row exists so that empty folders can be listed.
