---
id: UC-012
name: openFile
title: Leer un archivo
status: draft
origin: code
sourceOfTruth: code
---

# UC-012 Leer un archivo — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/openFile/README.md) | [Análisis](../../../analysis/use-cases/openFile/README.md) | [Diseño](../../../design/use-cases/openFile/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/openFile/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/openFile/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `FilesController` | controlador | `src/modules/files/files.controller.ts:18` | sí |
| `FilesService.get` | servicio | `src/modules/files/files.service.ts:377` | sí |
| `FilesService.batchGet` | servicio | `src/modules/files/files.service.ts:481` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "reads, changes and deletes files in batches" | paso 2 | `tests/integration/api-flow.spec.ts:489` |
| "deletes a file once when two deletions race, and publishes file_deleted once" | A2 | `tests/integration/api-edges.spec.ts:200` |
