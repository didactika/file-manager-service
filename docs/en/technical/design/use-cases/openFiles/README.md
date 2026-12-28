---
id: UC-003
name: openFiles
title: Find files
status: draft
origin: code
sourceOfTruth: code
---

# UC-003 Find files — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/openFiles/README.md) | [Analysis](../../../analysis/use-cases/openFiles/README.md) | **Design** | [Implementation](../../../implementation/use-cases/openFiles/README.md) | [Tests](../../../implementation/use-cases/openFiles/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/openFiles/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `FilesController.list` | controller | `src/modules/files/files.controller.ts` |
| `FilesService.list` | service | `src/modules/files/files.service.ts` |
| `FileNameSearch` | service | `src/modules/files/file-name-search.ts` |
| `RenditionsCache` | service | `src/modules/files/renditions-cache.ts` |
| `CursorUtils`, `HalPages` | utility | `src/shared/` |
| `FileListQuerySchema` | schema | `src/shared/http/api.schemas.ts` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `GET /v1/libraries/{provider}/{external_id}/files` | `uuid`, `folder`, `status`, `media_type`, `q`, `updated_since`, `include`, `page`, `limit`, `cursor` | `200` HAL: `data`, `pagination`, `_links` | `400`, `401`, `403`, `404` |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `file_manager.library`, `file` | read |
| `file_manager.attachment` | read, with `include=attachments` |
| `file_manager.file.renditions` | update, when what was kept is old |
