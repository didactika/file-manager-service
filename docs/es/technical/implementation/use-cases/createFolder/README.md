---
id: UC-017
name: createFolder
title: Crear una carpeta
status: draft
origin: code
sourceOfTruth: code
---

# UC-017 Crear una carpeta — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/createFolder/README.md) | [Análisis](../../../analysis/use-cases/createFolder/README.md) | [Diseño](../../../design/use-cases/createFolder/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/createFolder/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/createFolder/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `FoldersController` | controlador | `src/modules/folders/folders.controller.ts:17` | sí |
| `FoldersService.create` | servicio | `src/modules/folders/folders.service.ts:55` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "keeps folders and refuses to delete one that holds files" | paso 1 | `tests/integration/api-flow.spec.ts:507` |
