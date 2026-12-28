---
id: UC-014
name: refreshFile
title: Refresh a file from its provider
status: draft
origin: code
sourceOfTruth: code
---

# UC-014 Refresh a file from its provider — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/refreshFile/README.md) | [Analysis](../../../analysis/use-cases/refreshFile/README.md) | [Design](../../../design/use-cases/refreshFile/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/refreshFile/README.md#tests) |

Design: [README](../../../design/use-cases/refreshFile/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `FilesController` | controller | `src/modules/files/files.controller.ts:18` | yes |
| `FilesService.refresh` | service | `src/modules/files/files.service.ts:461` | yes |
| `FileStateService.apply` | service | `src/modules/files/file-state.service.ts:71` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "refreshes a file and forgets it when the provider no longer has it" | step 2, A1 | `tests/integration/api-flow.spec.ts:523` |
| "makes available a failed file the provider has prepared since, once, with its renditions, through a synchronisation and through a refresh" | step 2 | `tests/integration/file-life.spec.ts:95` |
