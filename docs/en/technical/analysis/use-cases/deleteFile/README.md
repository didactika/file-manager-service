---
id: UC-015
name: deleteFile
title: Delete files
status: draft
origin: code
sourceOfTruth: code
---

# UC-015 Delete files — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/deleteFile/README.md) | **Analysis** | [Design](../../../design/use-cases/deleteFile/README.md) | [Implementation](../../../implementation/use-cases/deleteFile/README.md) | [Tests](../../../implementation/use-cases/deleteFile/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/deleteFile/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| FilesApi | boundary | Receives the delete routes and the route of a task. |
| AccessGuard | control | Checks the scope of the route and the libraries the identity may see. |
| FileController | control | Deletes files and turns large batches into tasks. |
| FileStateController | control | Forgets a deleted file, leaves its mark and writes `file_deleted`. |
| ProviderGateway | control | Removes contents at the provider. |
| JobController | control | Runs batch tasks and pending removals. |
| File, Task, Job, DeletionMark, Event | entity | The record, the long work, the pending removal, the memory of the deletion and the fact. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

Nothing is left at the provider and nothing waits for a synchronisation: the removal job is queued in the transaction that deletes the record.
