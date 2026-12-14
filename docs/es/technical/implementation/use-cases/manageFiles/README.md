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
| `FilesController` | controlador | `src/modules/files/files.controller.ts:15` | sí |
| `FilesService.list` | servicio | `src/modules/files/files.service.ts:175` | sí |
| `FilesService.update` | servicio | `src/modules/files/files.service.ts:239` | sí |
| `FilesService.delete` | servicio | `src/modules/files/files.service.ts:254` | sí |
| `FilesService.refresh` | servicio | `src/modules/files/files.service.ts:271` | sí |
| `FilesService.batchUpdate`, `batchDelete` | servicio | `src/modules/files/files.service.ts:261`, `src/modules/files/files.service.ts:285` | sí |
| `FilesService.applyChanges` | servicio | `src/modules/files/files.service.ts:439` | sí |
| `FoldersService` | servicio | `src/modules/folders/folders.service.ts:13` | sí |
| `TasksService` | servicio | `src/modules/tasks/tasks.service.ts:16` | sí |
| `BatchRunner.run` | ejecutor de trabajos | `src/modules/worker/runners/batch.runner.ts:29` | sí |
| `FileStateService.forget` | servicio | `src/modules/files/file-state.service.ts:116` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "lists files newest first, page by page, with filters" | paso 1 | `tests/integration/api-flow.spec.ts:369` |
| "filters the file list by status, media type and text of the name" | paso 1 | `tests/integration/api-flow.spec.ts:392` |
| "publishes file_updated with only what changed, and nothing when nothing did" | paso 3, A3, RN-006 | `tests/integration/api-flow.spec.ts:186` |
| "reads, changes and deletes files in batches" | paso 2, A1 | `tests/integration/api-flow.spec.ts:409` |
| "keeps folders and refuses to delete one that holds files" | paso 5, A5 | `tests/integration/api-flow.spec.ts:426` |
| "refreshes a file and forgets it when the provider no longer has it" | A4 | `tests/integration/api-flow.spec.ts:442` |
| "runs a large batch as a task and moves its counters" | A2, RN-007 | `tests/integration/worker.spec.ts:171` |
| "writes and reads cursors and refuses foreign ones" | paso 1 | `tests/unit/shared.spec.ts:155` |
