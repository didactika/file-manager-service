---
id: UC-016
name: openFolders
title: List the folders
status: draft
origin: code
sourceOfTruth: code
---

# UC-016 List the folders — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/openFolders/README.md) | [Analysis](../../../analysis/use-cases/openFolders/README.md) | [Design](../../../design/use-cases/openFolders/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/openFolders/README.md#tests) |

Design: [README](../../../design/use-cases/openFolders/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `FoldersController` | controller | `src/modules/folders/folders.controller.ts:17` | yes |
| `FoldersService.list` | service | `src/modules/folders/folders.service.ts:30` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "keeps folders and refuses to delete one that holds files" | step 1 | `tests/integration/api-flow.spec.ts:507` |
