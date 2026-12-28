---
id: UC-013
name: editFile
title: Cambiar un archivo
status: draft
origin: code
sourceOfTruth: code
---

# UC-013 Cambiar un archivo — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/editFile/README.md) | [Análisis](../../../analysis/use-cases/editFile/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/editFile/README.md) | [Pruebas](../../../implementation/use-cases/editFile/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/editFile/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `FilesController.update`, `batchUpdate` | controlador | `src/modules/files/files.controller.ts` |
| `FilesService.update`, `batchUpdate`, `updateMany`, `applyChanges` | servicio | `src/modules/files/files.service.ts` |
| `TasksController`, `TasksService` | controlador, servicio | `src/modules/tasks/` |
| `BatchRunner` | ejecutor de trabajos | `src/modules/worker/runners/batch.runner.ts` |
| `FileUpdateSchema`, `BatchUpdateSchema` | esquema | `src/shared/http/api.schemas.ts` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `PATCH /v1/files/{uuid}` | `name`, `folder`, `metadata` | `200` con el archivo | `400`, `404`, `410 file_deleted` |
| `POST /v1/files/batch/update` | hasta 10.000 `items` | `200` con `results`, o `202` con una tarea | `400` |
| `GET /v1/tasks/{uuid}` | nada | `200` con estado, contadores y resultado | `404` |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `file_manager.file` | lectura, actualización |
| `file_manager.folder` | inserción |
| `file_manager.task` | inserción, actualización |
| `operations.process_queue` | inserción de `BATCH_UPDATE` |
| `resilientmq.outbox_events` | inserción de `file_updated` |
