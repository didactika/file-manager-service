---
id: UC-003
name: openFiles
title: Buscar archivos
status: draft
origin: code
sourceOfTruth: code
---

# UC-003 Buscar archivos — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/openFiles/README.md) | [Análisis](../../../analysis/use-cases/openFiles/README.md) | [Diseño](../../../design/use-cases/openFiles/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/openFiles/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/openFiles/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `FilesController` | controlador | `src/modules/files/files.controller.ts:18` | sí |
| `FilesService.list` | servicio | `src/modules/files/files.service.ts:322` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "lists files newest first, page by page, with filters" | pasos 1, 3 | `tests/integration/api-flow.spec.ts:435` |
| "filters the file list by uuid, status, media type and text of the name, uuid or provider id" | paso 1 | `tests/integration/api-flow.spec.ts:462` |
| "refuses a cursor it did not write with 400, whatever it holds" | A1 | `tests/integration/api-edges.spec.ts:149` |
| "refuses list filters it cannot apply instead of matching nothing" | A1 | `tests/integration/api-edges.spec.ts:357` |
| "answers a list with renditions from what the files keep, without asking the provider again" | paso 2 | `tests/integration/consistency.spec.ts:197` |
