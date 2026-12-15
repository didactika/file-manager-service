---
id: UC-007
name: synchroniseLibrary
title: Sincronizar una biblioteca
status: draft
origin: code
sourceOfTruth: code
---

# UC-007 Sincronizar una biblioteca — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/synchroniseLibrary/README.md) | [Análisis](../../../analysis/use-cases/synchroniseLibrary/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/synchroniseLibrary/README.md) | [Pruebas](../../../implementation/use-cases/synchroniseLibrary/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/synchroniseLibrary/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `LibrariesService.synchronise` | servicio | `src/modules/libraries/libraries.service.ts` |
| `LibrarySyncRunner` | ejecutor de trabajos | `src/modules/worker/runners/library-sync.runner.ts` |
| `LibrarySyncPageRunner.run`, `applyPage`, `adopt`, `finish` | ejecutor de trabajos | `src/modules/worker/runners/library-sync-page.runner.ts` |
| `StorageProvider.list` | módulo de proveedor | `src/modules/providers/core/storage-provider.ts` |
| `FileStateService.apply`, `forget` | servicio | `src/modules/files/file-state.service.ts` |
| `TasksService.create`, `start`, `progress`, `finish` | servicio | `src/modules/tasks/tasks.service.ts` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `POST /v1/libraries/{provider}/{external_id}/sync` | nada | `202` con la tarea | `404`, `501 not_supported` |
| `GET /v1/tasks/{uuid}` | nada | `200` con `status`, `total`, `done`, `failed`, `result` | `404` |
| Evento `library_synchronised` | la biblioteca, la tarea, los recuentos | una fila en la bandeja de salida | ninguno |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `file_manager.task` | inserción, actualización |
| `file_manager.file` | inserción, actualización de `synced_at`, borrado |
| `file_manager.attachment` | inserción de los que no conocía |
| `operations.deleted_record` | lectura; inserción o actualización para los archivos quitados |
| `operations.process_queue` | inserción de `LIBRARY_SYNC`, `LIBRARY_SYNC_PAGE` |
| `resilientmq.outbox_events` | inserción |
