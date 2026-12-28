---
id: UC-018
name: deleteFolder
title: Borrar una carpeta
status: draft
origin: code
sourceOfTruth: code
---

# UC-018 Borrar una carpeta — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/deleteFolder/README.md) | [Análisis](../../../analysis/use-cases/deleteFolder/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/deleteFolder/README.md) | [Pruebas](../../../implementation/use-cases/deleteFolder/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/deleteFolder/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `FoldersController.delete` | controlador | `src/modules/folders/folders.controller.ts` |
| `FoldersService.delete` | servicio | `src/modules/folders/folders.service.ts` |
| `FolderDeleteQuerySchema` | esquema | `src/shared/http/api.schemas.ts` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `DELETE /v1/libraries/{provider}/{external_id}/folders` | `path` | `204` | `400`, `404`, `409 folder_not_empty` |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `file_manager.file` | lectura |
| `file_manager.folder` | borrado |
| `operations.audit_log` | inserción |
