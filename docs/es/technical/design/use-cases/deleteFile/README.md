---
id: UC-015
name: deleteFile
title: Borrar archivos
status: draft
origin: code
sourceOfTruth: code
---

# UC-015 Borrar archivos — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/deleteFile/README.md) | [Análisis](../../../analysis/use-cases/deleteFile/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/deleteFile/README.md) | [Pruebas](../../../implementation/use-cases/deleteFile/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/deleteFile/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `FilesController.delete`, `batchDelete` | controlador | `src/modules/files/files.controller.ts` |
| `FilesService.delete`, `batchDelete`, `deleteMany` | servicio | `src/modules/files/files.service.ts` |
| `FileStateService.forget`, `forgetMany`, `mark` | servicio | `src/modules/files/file-state.service.ts` |
| `ProviderCleanup` | servicio | `src/modules/files/provider-cleanup.ts` |
| `ProviderObjectRemovalRunner`, `BatchRunner` | ejecutores de trabajos | `src/modules/worker/runners/` |
| `BatchDeleteSchema` | esquema | `src/shared/http/api.schemas.ts` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `DELETE /v1/files/{uuid}` | nada | `204` | `404`, `410 file_deleted` |
| `POST /v1/files/batch/delete` | hasta 10.000 `uuids` | `200` con `results`, o `202` con una tarea | `400` |
| `GET /v1/tasks/{uuid}` | nada | `200` con estado, contadores y resultado | `404` |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `file_manager.file` | borrado |
| `file_manager.attachment`, `upload`, `access_grant` | se borran con su archivo, en cascada |
| `operations.deleted_record` | inserción o actualización de la marca |
| `operations.process_queue` | inserción de `PROVIDER_OBJECT_DELETION` o `BATCH_DELETE` |
| `resilientmq.outbox_events` | inserción de `file_deleted` |
