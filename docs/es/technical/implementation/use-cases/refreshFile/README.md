---
id: UC-014
name: refreshFile
title: Actualizar un archivo desde su proveedor
status: draft
origin: code
sourceOfTruth: code
---

# UC-014 Actualizar un archivo desde su proveedor — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/refreshFile/README.md) | [Análisis](../../../analysis/use-cases/refreshFile/README.md) | [Diseño](../../../design/use-cases/refreshFile/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/refreshFile/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/refreshFile/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `FilesController` | controlador | `src/modules/files/files.controller.ts:18` | sí |
| `FilesService.refresh` | servicio | `src/modules/files/files.service.ts:461` | sí |
| `FileStateService.apply` | servicio | `src/modules/files/file-state.service.ts:71` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "refreshes a file and forgets it when the provider no longer has it" | paso 2, A1 | `tests/integration/api-flow.spec.ts:523` |
| "makes available a failed file the provider has prepared since, once, with its renditions, through a synchronisation and through a refresh" | paso 2 | `tests/integration/file-life.spec.ts:95` |
