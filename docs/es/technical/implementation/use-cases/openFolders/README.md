---
id: UC-016
name: openFolders
title: Listar las carpetas
status: draft
origin: code
sourceOfTruth: code
---

# UC-016 Listar las carpetas — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/openFolders/README.md) | [Análisis](../../../analysis/use-cases/openFolders/README.md) | [Diseño](../../../design/use-cases/openFolders/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/openFolders/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/openFolders/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `FoldersController` | controlador | `src/modules/folders/folders.controller.ts:17` | sí |
| `FoldersService.list` | servicio | `src/modules/folders/folders.service.ts:30` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "keeps folders and refuses to delete one that holds files" | paso 1 | `tests/integration/api-flow.spec.ts:507` |
