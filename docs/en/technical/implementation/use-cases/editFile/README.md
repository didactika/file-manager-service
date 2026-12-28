---
id: UC-013
name: editFile
title: Change a file
status: draft
origin: code
sourceOfTruth: code
---

# UC-013 Change a file — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/editFile/README.md) | [Analysis](../../../analysis/use-cases/editFile/README.md) | [Design](../../../design/use-cases/editFile/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/editFile/README.md#tests) |

Design: [README](../../../design/use-cases/editFile/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `FilesController` | controller | `src/modules/files/files.controller.ts:18` | yes |
| `FilesService.update` | service | `src/modules/files/files.service.ts:394` | yes |
| `FilesService.batchUpdate` | service | `src/modules/files/files.service.ts:506` | yes |
| `FilesService.updateMany` | service | `src/modules/files/files.service.ts:554` | yes |
| `FilesService.applyChanges` | service | `src/modules/files/files.service.ts:639` | yes |
| `BatchRunner.run` | job runner | `src/modules/worker/runners/batch.runner.ts:38` | yes |
| `TasksService.get` | service | `src/modules/tasks/tasks.service.ts:72` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "publishes file_updated with only what changed, and nothing when nothing did" | steps 1, 2, A5, RN-006 | `tests/integration/api-flow.spec.ts:242` |
| "reads, changes and deletes files in batches" | A1 | `tests/integration/api-flow.spec.ts:489` |
| "runs a large batch as a task and moves its counters" | A2, A3, RN-007 | `tests/integration/worker.spec.ts:173` |
| "checks the key of whoever asked for a batch again when it runs" | A4 | `tests/integration/consistency.spec.ts:111` |
| "completes a batch partially when some of its items cannot be done, and counts each chunk once" | A3 | `tests/integration/consistency.spec.ts:140` |
