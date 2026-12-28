---
id: UC-018
name: deleteFolder
title: Borrar una carpeta
status: draft
origin: code
sourceOfTruth: code
---

# UC-018 Borrar una carpeta — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/deleteFolder/README.md) | [Análisis](../../../analysis/use-cases/deleteFolder/README.md) | [Diseño](../../../design/use-cases/deleteFolder/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/deleteFolder/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/deleteFolder/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `FoldersController` | controlador | `src/modules/folders/folders.controller.ts:17` | sí |
| `FoldersService.delete` | servicio | `src/modules/folders/folders.service.ts:73` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "keeps folders and refuses to delete one that holds files" | paso 1, A1 | `tests/integration/api-flow.spec.ts:507` |
