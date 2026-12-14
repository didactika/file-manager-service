---
id: UC-003
name: manageFiles
title: Find, change and delete files
status: draft
origin: code
sourceOfTruth: code
---

# UC-003 Find, change and delete files — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/manageFiles/README.md) | [Analysis](../../../analysis/use-cases/manageFiles/README.md) | [Design](../../../design/use-cases/manageFiles/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/manageFiles/README.md#tests) |

Design: [README](../../../design/use-cases/manageFiles/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `FilesController` | controller | `src/modules/files/files.controller.ts:15` | yes |
| `FilesService.list` | service | `src/modules/files/files.service.ts:175` | yes |
| `FilesService.update` | service | `src/modules/files/files.service.ts:239` | yes |
| `FilesService.delete` | service | `src/modules/files/files.service.ts:254` | yes |
| `FilesService.refresh` | service | `src/modules/files/files.service.ts:271` | yes |
| `FilesService.batchUpdate`, `batchDelete` | service | `src/modules/files/files.service.ts:261`, `src/modules/files/files.service.ts:285` | yes |
| `FilesService.applyChanges` | service | `src/modules/files/files.service.ts:439` | yes |
| `FoldersService` | service | `src/modules/folders/folders.service.ts:13` | yes |
| `TasksService` | service | `src/modules/tasks/tasks.service.ts:16` | yes |
| `BatchRunner.run` | job runner | `src/modules/worker/runners/batch.runner.ts:29` | yes |
| `FileStateService.forget` | service | `src/modules/files/file-state.service.ts:116` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "lists files newest first, page by page, with filters" | step 1 | `tests/integration/api-flow.spec.ts:369` |
| "filters the file list by status, media type and text of the name" | step 1 | `tests/integration/api-flow.spec.ts:392` |
| "publishes file_updated with only what changed, and nothing when nothing did" | step 3, A3, RN-006 | `tests/integration/api-flow.spec.ts:186` |
| "reads, changes and deletes files in batches" | step 2, A1 | `tests/integration/api-flow.spec.ts:409` |
| "keeps folders and refuses to delete one that holds files" | step 5, A5 | `tests/integration/api-flow.spec.ts:426` |
| "refreshes a file and forgets it when the provider no longer has it" | A4 | `tests/integration/api-flow.spec.ts:442` |
| "runs a large batch as a task and moves its counters" | A2, RN-007 | `tests/integration/worker.spec.ts:171` |
| "writes and reads cursors and refuses foreign ones" | step 1 | `tests/unit/shared.spec.ts:155` |
