---
id: UC-017
name: createFolder
title: Create a folder
status: draft
origin: code
sourceOfTruth: code
---

# UC-017 Create a folder — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/createFolder/README.md) | [Analysis](../../../analysis/use-cases/createFolder/README.md) | [Design](../../../design/use-cases/createFolder/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/createFolder/README.md#tests) |

Design: [README](../../../design/use-cases/createFolder/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `FoldersController` | controller | `src/modules/folders/folders.controller.ts:17` | yes |
| `FoldersService.create` | service | `src/modules/folders/folders.service.ts:55` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "keeps folders and refuses to delete one that holds files" | step 1 | `tests/integration/api-flow.spec.ts:507` |
