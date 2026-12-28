---
id: UC-016
name: openFolders
title: Listar las carpetas
status: draft
origin: code
sourceOfTruth: code
---

# UC-016 Listar las carpetas — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/openFolders/README.md) | [Análisis](../../../analysis/use-cases/openFolders/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/openFolders/README.md) | [Pruebas](../../../implementation/use-cases/openFolders/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/openFolders/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `FoldersController.list` | controlador | `src/modules/folders/folders.controller.ts` |
| `FoldersService.list` | servicio | `src/modules/folders/folders.service.ts` |
| `FolderListQuerySchema` | esquema | `src/shared/http/api.schemas.ts` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `GET /v1/libraries/{provider}/{external_id}/folders` | `parent`, `page`, `limit` | `200` HAL: `data`, `pagination`, `_links` | `400`, `404` |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `file_manager.folder`, `file` | lectura |
