---
id: UC-015
name: deleteFile
title: Delete files
status: draft
origin: code
sourceOfTruth: code
---

# UC-015 Delete files — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/deleteFile/README.md) | [Analysis](../../../analysis/use-cases/deleteFile/README.md) | [Design](../../../design/use-cases/deleteFile/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/deleteFile/README.md#tests) |

Design: [README](../../../design/use-cases/deleteFile/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `FilesController` | controller | `src/modules/files/files.controller.ts:18` | yes |
| `FilesService.delete` | service | `src/modules/files/files.service.ts:415` | yes |
| `FilesService.batchDelete` | service | `src/modules/files/files.service.ts:530` | yes |
| `FilesService.deleteMany` | service | `src/modules/files/files.service.ts:588` | yes |
| `FileStateService.forgetMany` | service | `src/modules/files/file-state.service.ts:248` | yes |
| `ProviderCleanup.scheduleDeletions` | service | `src/modules/files/provider-cleanup.ts:58` | yes |
| `ProviderObjectRemovalRunner` | job runner | `src/modules/worker/runners/provider-object-removal.runner.ts:25` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "deletes a file at once and leaves its removal at the provider to a job when the provider fails, which tries until it is gone" | step 1, A1 | `tests/integration/provider-cleanup.spec.ts:93` |
| "cancels the removal job when the provider removes the file at once, also for a batch" | step 2, A2 | `tests/integration/provider-cleanup.spec.ts:117` |
| "reads, changes and deletes files in batches" | A2 | `tests/integration/api-flow.spec.ts:489` |
| "deletes a file once when two deletions race, and publishes file_deleted once" | A5 | `tests/integration/api-edges.spec.ts:200` |
