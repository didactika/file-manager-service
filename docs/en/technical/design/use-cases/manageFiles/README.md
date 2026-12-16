---
id: UC-003
name: manageFiles
title: Find, change and delete files
status: draft
origin: code
sourceOfTruth: code
---

# UC-003 Find, change and delete files — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/manageFiles/README.md) | [Analysis](../../../analysis/use-cases/manageFiles/README.md) | **Design** | [Implementation](../../../implementation/use-cases/manageFiles/README.md) | [Tests](../../../implementation/use-cases/manageFiles/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/manageFiles/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `FilesController` | controller | `src/modules/files/files.controller.ts` |
| `FilesService.list`, `get`, `update`, `delete`, `refresh`, `batchGet`, `batchUpdate`, `batchDelete` | service | `src/modules/files/files.service.ts` |
| `FoldersController`, `FoldersService` | controller, service | `src/modules/folders/` |
| `TasksController`, `TasksService` | controller, service | `src/modules/tasks/` |
| `BatchRunner` | job runner | `src/modules/worker/runners/batch.runner.ts` |
| `FileStateService.forget`, `mark` | service | `src/modules/files/file-state.service.ts` |
| `CursorUtils` | utility | `src/shared/utils/cursor.utils.ts` |
| `FileListQuerySchema`, `FileUpdateSchema`, `BatchGetSchema`, `BatchUpdateSchema`, `BatchDeleteSchema` | schema | `src/shared/http/api.schemas.ts` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `GET /v1/libraries/{provider}/{external_id}/files` | `folder`, `status`, `media_type`, `q`, `updated_since`, `include`, `page`, `limit`, `cursor` | `200` HAL: `data`, `pagination`, `_links` | `400`, `404` |
| `GET /v1/files/{uuid}`, `POST /v1/files/batch/get` | `uuid`, or up to 500 `uuids`; `include` | `200` with the file, or `items` and `not_found` | `400`, `404` |
| `PATCH /v1/files/{uuid}` | `name`, `folder`, `metadata` | `200` with the file | `400`, `404` |
| `DELETE /v1/files/{uuid}` | none | `204` | `404`, `502 provider_error` |
| `POST /v1/files/{uuid}/refresh` | none | `200` with the file | `404`, `502` |
| `POST /v1/files/batch/update`, `POST /v1/files/batch/delete` | up to 10,000 `items` or `uuids` | `200` with `results`, or `202` with a task | `400` |
| `GET /v1/tasks/{uuid}` | none | `200` with status, counters and result | `404` |
| `GET`, `POST`, `DELETE /v1/libraries/{provider}/{external_id}/folders` | `parent`, or `path` | `200` list, `201` folder, `204` | `400`, `404`, `409 folder_not_empty` |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `file_manager.file` | read, update, delete |
| `file_manager.folder` | read, insert, delete |
| `file_manager.attachment`, `upload`, `access_grant` | deleted with their file, by cascade |
| `file_manager.task` | insert, update |
| `operations.deleted_record` | upsert the mark |
| `operations.process_queue` | insert `BATCH_UPDATE` or `BATCH_DELETE` |
| `resilientmq.outbox_events` | insert `file_updated`, `file_deleted` |
