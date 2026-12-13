---
id: UC-003
name: manageFiles
title: Find, change and delete files
status: draft
origin: code
sourceOfTruth: code
---

# UC-003 Find, change and delete files — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/manageFiles/README.md) | **Analysis** | [Design](../../../design/use-cases/manageFiles/README.md) | [Implementation](../../../implementation/use-cases/manageFiles/README.md) | [Tests](../../../implementation/use-cases/manageFiles/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/manageFiles/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| HTTP API | boundary | Receives the routes of files, folders and tasks. |
| Access guard | control | Checks the scope of each route and the libraries the identity may see. |
| File manager | control | Lists, reads, changes and deletes files; turns large batches into tasks. |
| File state keeper | control | Forgets a deleted file, leaves its mark and writes `file_deleted`. |
| Provider gateway | control | Tells renditions, reads the state, deletes contents. |
| Worker | control | Runs batch tasks in chunks. |
| File, Folder, Task, Event | entity | The records, their grouping, the long work and the facts. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

The content is deleted at the provider before the record, so a provider that fails leaves the file as it was. Folders are paths: a file names its folder, and a folder row exists so that empty folders can be listed.
