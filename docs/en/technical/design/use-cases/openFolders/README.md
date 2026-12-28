---
id: UC-016
name: openFolders
title: List the folders
status: draft
origin: code
sourceOfTruth: code
---

# UC-016 List the folders — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/openFolders/README.md) | [Analysis](../../../analysis/use-cases/openFolders/README.md) | **Design** | [Implementation](../../../implementation/use-cases/openFolders/README.md) | [Tests](../../../implementation/use-cases/openFolders/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/openFolders/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `FoldersController.list` | controller | `src/modules/folders/folders.controller.ts` |
| `FoldersService.list` | service | `src/modules/folders/folders.service.ts` |
| `FolderListQuerySchema` | schema | `src/shared/http/api.schemas.ts` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `GET /v1/libraries/{provider}/{external_id}/folders` | `parent`, `page`, `limit` | `200` HAL: `data`, `pagination`, `_links` | `400`, `404` |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `file_manager.folder`, `file` | read |
