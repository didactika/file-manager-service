---
id: UC-003
name: openFiles
title: Buscar archivos
status: draft
origin: code
sourceOfTruth: code
---

# UC-003 Buscar archivos — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/openFiles/README.md) | [Análisis](../../../analysis/use-cases/openFiles/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/openFiles/README.md) | [Pruebas](../../../implementation/use-cases/openFiles/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/openFiles/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `FilesController.list` | controlador | `src/modules/files/files.controller.ts` |
| `FilesService.list` | servicio | `src/modules/files/files.service.ts` |
| `FileNameSearch` | servicio | `src/modules/files/file-name-search.ts` |
| `RenditionsCache` | servicio | `src/modules/files/renditions-cache.ts` |
| `CursorUtils`, `HalPages` | utilidad | `src/shared/` |
| `FileListQuerySchema` | esquema | `src/shared/http/api.schemas.ts` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `GET /v1/libraries/{provider}/{external_id}/files` | `uuid`, `folder`, `status`, `media_type`, `q`, `updated_since`, `include`, `page`, `limit`, `cursor` | `200` HAL: `data`, `pagination`, `_links` | `400`, `401`, `403`, `404` |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `file_manager.library`, `file` | lectura |
| `file_manager.attachment` | lectura, con `include=attachments` |
| `file_manager.file.renditions` | actualización, cuando lo guardado es antiguo |
