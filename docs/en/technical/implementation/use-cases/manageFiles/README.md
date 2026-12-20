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
| `FilesController` | controller | `src/modules/files/files.controller.ts:18` | yes |
| `FilesService.list` | service | `src/modules/files/files.service.ts:322` | yes |
| `FilesService.update` | service | `src/modules/files/files.service.ts:394` | yes |
| `FilesService.delete` | service | `src/modules/files/files.service.ts:415` | yes |
| `FilesService.refresh` | service | `src/modules/files/files.service.ts:461` | yes |
| `FilesService.batchUpdate`, `batchDelete` | service | `src/modules/files/files.service.ts:506`, `src/modules/files/files.service.ts:530` | yes |
| `FilesService.applyChanges` | service | `src/modules/files/files.service.ts:639` | yes |
| `FoldersService` | service | `src/modules/folders/folders.service.ts:15` | yes |
| `TasksService` | service | `src/modules/tasks/tasks.service.ts:21` | yes |
| `BatchRunner.run` | job runner | `src/modules/worker/runners/batch.runner.ts:38` | yes |
| `FileStateService.forget` | service | `src/modules/files/file-state.service.ts:228` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "lists files newest first, page by page, with filters" | step 1 | `tests/integration/api-flow.spec.ts:435` |
| "filters the file list by status, media type and text of the name" | step 1 | `tests/integration/api-flow.spec.ts:462` |
| "publishes file_updated with only what changed, and nothing when nothing did" | step 3, A3, RN-006 | `tests/integration/api-flow.spec.ts:242` |
| "reads, changes and deletes files in batches" | step 2, A1 | `tests/integration/api-flow.spec.ts:489` |
| "keeps folders and refuses to delete one that holds files" | step 5, A5 | `tests/integration/api-flow.spec.ts:507` |
| "refreshes a file and forgets it when the provider no longer has it" | A4 | `tests/integration/api-flow.spec.ts:523` |
| "runs a large batch as a task and moves its counters" | A2, RN-007 | `tests/integration/worker.spec.ts:173` |
| "writes and reads cursors and refuses foreign ones" | step 1 | `tests/unit/shared.spec.ts:158` |
