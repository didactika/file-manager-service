---
id: UC-003
name: manageFiles
title: Buscar, cambiar y borrar archivos
status: draft
origin: code
sourceOfTruth: code
---

# UC-003 Buscar, cambiar y borrar archivos — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/manageFiles/README.md) | [Análisis](../../../analysis/use-cases/manageFiles/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/manageFiles/README.md) | [Pruebas](../../../implementation/use-cases/manageFiles/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/manageFiles/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `FilesController` | controlador | `src/modules/files/files.controller.ts` |
| `FilesService.list`, `get`, `update`, `delete`, `refresh`, `batchGet`, `batchUpdate`, `batchDelete` | servicio | `src/modules/files/files.service.ts` |
| `FoldersController`, `FoldersService` | controlador, servicio | `src/modules/folders/` |
| `TasksController`, `TasksService` | controlador, servicio | `src/modules/tasks/` |
| `BatchRunner` | ejecutor de trabajos | `src/modules/worker/runners/batch.runner.ts` |
| `FileStateService.forget`, `mark` | servicio | `src/modules/files/file-state.service.ts` |
| `CursorUtils` | utilidad | `src/shared/utils/cursor.utils.ts` |
| `FileListQuerySchema`, `FileUpdateSchema`, `BatchGetSchema`, `BatchUpdateSchema`, `BatchDeleteSchema` | esquema | `src/shared/http/api.schemas.ts` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `GET /v1/libraries/{provider}/{external_id}/files` | `folder`, `status`, `media_type`, `q`, `updated_since`, `include`, `page`, `limit`, `cursor` | `200` HAL: `data`, `pagination`, `_links` | `400`, `404` |
| `GET /v1/files/{uuid}`, `POST /v1/files/batch/get` | `uuid`, o hasta 500 `uuids`; `include` | `200` con el archivo, o `items` y `not_found` | `400`, `404` |
| `PATCH /v1/files/{uuid}` | `name`, `folder`, `metadata` | `200` con el archivo | `400`, `404` |
| `DELETE /v1/files/{uuid}` | nada | `204` | `404`, `502 provider_error` |
| `POST /v1/files/{uuid}/refresh` | nada | `200` con el archivo | `404`, `502` |
| `POST /v1/files/batch/update`, `POST /v1/files/batch/delete` | hasta 10.000 `items` o `uuids` | `200` con `results`, o `202` con una tarea | `400` |
| `GET /v1/tasks/{uuid}` | nada | `200` con estado, contadores y resultado | `404` |
| `GET`, `POST`, `DELETE /v1/libraries/{provider}/{external_id}/folders` | `parent`, o `path` | `200` lista, `201` carpeta, `204` | `400`, `404`, `409 folder_not_empty` |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `file_manager.file` | lectura, actualización, borrado |
| `file_manager.folder` | lectura, inserción, borrado |
| `file_manager.attachment`, `upload`, `access_grant` | se borran con su archivo, en cascada |
| `file_manager.task` | inserción, actualización |
| `operations.deleted_record` | inserción o actualización de la marca |
| `operations.process_queue` | inserción de `BATCH_UPDATE` o `BATCH_DELETE` |
| `resilientmq.outbox_events` | inserción de `file_updated`, `file_deleted` |
