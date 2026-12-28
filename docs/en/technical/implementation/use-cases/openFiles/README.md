---
id: UC-003
name: openFiles
title: Find files
status: draft
origin: code
sourceOfTruth: code
---

# UC-003 Find files — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/openFiles/README.md) | [Analysis](../../../analysis/use-cases/openFiles/README.md) | [Design](../../../design/use-cases/openFiles/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/openFiles/README.md#tests) |

Design: [README](../../../design/use-cases/openFiles/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `FilesController` | controller | `src/modules/files/files.controller.ts:18` | yes |
| `FilesService.list` | service | `src/modules/files/files.service.ts:322` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "lists files newest first, page by page, with filters" | steps 1, 3 | `tests/integration/api-flow.spec.ts:435` |
| "filters the file list by uuid, status, media type and text of the name, uuid or provider id" | step 1 | `tests/integration/api-flow.spec.ts:462` |
| "refuses a cursor it did not write with 400, whatever it holds" | A1 | `tests/integration/api-edges.spec.ts:149` |
| "refuses list filters it cannot apply instead of matching nothing" | A1 | `tests/integration/api-edges.spec.ts:357` |
| "answers a list with renditions from what the files keep, without asking the provider again" | step 2 | `tests/integration/consistency.spec.ts:197` |
