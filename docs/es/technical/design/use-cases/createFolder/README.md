---
id: UC-017
name: createFolder
title: Crear una carpeta
status: draft
origin: code
sourceOfTruth: code
---

# UC-017 Crear una carpeta — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/createFolder/README.md) | [Análisis](../../../analysis/use-cases/createFolder/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/createFolder/README.md) | [Pruebas](../../../implementation/use-cases/createFolder/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/createFolder/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `FoldersController.create` | controlador | `src/modules/folders/folders.controller.ts` |
| `FoldersService.create` | servicio | `src/modules/folders/folders.service.ts` |
| `FolderCreateSchema` | esquema | `src/shared/http/api.schemas.ts` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `POST /v1/libraries/{provider}/{external_id}/folders` | `path` | `201` con `path` y `files` | `400`, `404` |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `file_manager.folder` | inserción |
| `operations.audit_log` | inserción |
