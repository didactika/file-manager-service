---
id: UC-012
name: openFile
title: Read a file
status: draft
origin: code
sourceOfTruth: code
---

# UC-012 Read a file — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/openFile/README.md) | [Analysis](../../../analysis/use-cases/openFile/README.md) | [Design](../../../design/use-cases/openFile/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/openFile/README.md#tests) |

Design: [README](../../../design/use-cases/openFile/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `FilesController` | controller | `src/modules/files/files.controller.ts:18` | yes |
| `FilesService.get` | service | `src/modules/files/files.service.ts:377` | yes |
| `FilesService.batchGet` | service | `src/modules/files/files.service.ts:481` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "reads, changes and deletes files in batches" | step 2 | `tests/integration/api-flow.spec.ts:489` |
| "deletes a file once when two deletions race, and publishes file_deleted once" | A2 | `tests/integration/api-edges.spec.ts:200` |
