---
id: UC-015
name: deleteFile
title: Borrar archivos
status: draft
origin: code
sourceOfTruth: code
---

# UC-015 Borrar archivos — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/deleteFile/README.md) | [Análisis](../../../analysis/use-cases/deleteFile/README.md) | [Diseño](../../../design/use-cases/deleteFile/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/deleteFile/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/deleteFile/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `FilesController` | controlador | `src/modules/files/files.controller.ts:18` | sí |
| `FilesService.delete` | servicio | `src/modules/files/files.service.ts:415` | sí |
| `FilesService.batchDelete` | servicio | `src/modules/files/files.service.ts:530` | sí |
| `FilesService.deleteMany` | servicio | `src/modules/files/files.service.ts:588` | sí |
| `FileStateService.forgetMany` | servicio | `src/modules/files/file-state.service.ts:248` | sí |
| `ProviderCleanup.scheduleDeletions` | servicio | `src/modules/files/provider-cleanup.ts:58` | sí |
| `ProviderObjectRemovalRunner` | ejecutor de trabajos | `src/modules/worker/runners/provider-object-removal.runner.ts:25` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "deletes a file at once and leaves its removal at the provider to a job when the provider fails, which tries until it is gone" | paso 1, A1 | `tests/integration/provider-cleanup.spec.ts:93` |
| "cancels the removal job when the provider removes the file at once, also for a batch" | paso 2, A2 | `tests/integration/provider-cleanup.spec.ts:117` |
| "reads, changes and deletes files in batches" | A2 | `tests/integration/api-flow.spec.ts:489` |
| "deletes a file once when two deletions race, and publishes file_deleted once" | A5 | `tests/integration/api-edges.spec.ts:200` |
