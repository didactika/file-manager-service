---
id: UC-013
name: editFile
title: Cambiar un archivo
status: draft
origin: code
sourceOfTruth: code
---

# UC-013 Cambiar un archivo — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/editFile/README.md) | [Análisis](../../../analysis/use-cases/editFile/README.md) | [Diseño](../../../design/use-cases/editFile/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/editFile/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/editFile/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `FilesController` | controlador | `src/modules/files/files.controller.ts:18` | sí |
| `FilesService.update` | servicio | `src/modules/files/files.service.ts:394` | sí |
| `FilesService.batchUpdate` | servicio | `src/modules/files/files.service.ts:506` | sí |
| `FilesService.updateMany` | servicio | `src/modules/files/files.service.ts:554` | sí |
| `FilesService.applyChanges` | servicio | `src/modules/files/files.service.ts:639` | sí |
| `BatchRunner.run` | ejecutor de trabajos | `src/modules/worker/runners/batch.runner.ts:38` | sí |
| `TasksService.get` | servicio | `src/modules/tasks/tasks.service.ts:72` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "publishes file_updated with only what changed, and nothing when nothing did" | pasos 1, 2, A5, RN-006 | `tests/integration/api-flow.spec.ts:242` |
| "reads, changes and deletes files in batches" | A1 | `tests/integration/api-flow.spec.ts:489` |
| "runs a large batch as a task and moves its counters" | A2, A3, RN-007 | `tests/integration/worker.spec.ts:173` |
| "checks the key of whoever asked for a batch again when it runs" | A4 | `tests/integration/consistency.spec.ts:111` |
| "completes a batch partially when some of its items cannot be done, and counts each chunk once" | A3 | `tests/integration/consistency.spec.ts:140` |
