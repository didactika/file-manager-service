---
id: UC-003
name: manageFiles
title: Buscar, cambiar y borrar archivos
status: draft
origin: code
sourceOfTruth: code
---

# UC-003 Buscar, cambiar y borrar archivos — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/manageFiles/README.md) | [Análisis](../../../analysis/use-cases/manageFiles/README.md) | [Diseño](../../../design/use-cases/manageFiles/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/manageFiles/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/manageFiles/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `FilesController` | controlador | `src/modules/files/files.controller.ts:18` | sí |
| `FilesService.list` | servicio | `src/modules/files/files.service.ts:322` | sí |
| `FilesService.update` | servicio | `src/modules/files/files.service.ts:394` | sí |
| `FilesService.delete` | servicio | `src/modules/files/files.service.ts:415` | sí |
| `FilesService.refresh` | servicio | `src/modules/files/files.service.ts:461` | sí |
| `FilesService.batchUpdate`, `batchDelete` | servicio | `src/modules/files/files.service.ts:506`, `src/modules/files/files.service.ts:530` | sí |
| `FilesService.applyChanges` | servicio | `src/modules/files/files.service.ts:639` | sí |
| `FoldersService` | servicio | `src/modules/folders/folders.service.ts:15` | sí |
| `TasksService` | servicio | `src/modules/tasks/tasks.service.ts:21` | sí |
| `BatchRunner.run` | ejecutor de trabajos | `src/modules/worker/runners/batch.runner.ts:38` | sí |
| `FileStateService.forget` | servicio | `src/modules/files/file-state.service.ts:219` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "lists files newest first, page by page, with filters" | paso 1 | `tests/integration/api-flow.spec.ts:435` |
| "filters the file list by status, media type and text of the name" | paso 1 | `tests/integration/api-flow.spec.ts:462` |
| "publishes file_updated with only what changed, and nothing when nothing did" | paso 3, A3, RN-006 | `tests/integration/api-flow.spec.ts:242` |
| "reads, changes and deletes files in batches" | paso 2, A1 | `tests/integration/api-flow.spec.ts:489` |
| "keeps folders and refuses to delete one that holds files" | paso 5, A5 | `tests/integration/api-flow.spec.ts:507` |
| "refreshes a file and forgets it when the provider no longer has it" | A4 | `tests/integration/api-flow.spec.ts:523` |
| "runs a large batch as a task and moves its counters" | A2, RN-007 | `tests/integration/worker.spec.ts:173` |
| "writes and reads cursors and refuses foreign ones" | paso 1 | `tests/unit/shared.spec.ts:158` |
