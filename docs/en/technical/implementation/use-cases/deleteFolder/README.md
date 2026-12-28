---
id: UC-018
name: deleteFolder
title: Delete a folder
status: draft
origin: code
sourceOfTruth: code
---

# UC-018 Delete a folder — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/deleteFolder/README.md) | [Analysis](../../../analysis/use-cases/deleteFolder/README.md) | [Design](../../../design/use-cases/deleteFolder/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/deleteFolder/README.md#tests) |

Design: [README](../../../design/use-cases/deleteFolder/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `FoldersController` | controller | `src/modules/folders/folders.controller.ts:17` | yes |
| `FoldersService.delete` | service | `src/modules/folders/folders.service.ts:73` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "keeps folders and refuses to delete one that holds files" | step 1, A1 | `tests/integration/api-flow.spec.ts:507` |
