---
id: UC-012
name: openFile
title: Leer un archivo
status: draft
origin: code
sourceOfTruth: code
---

# UC-012 Leer un archivo — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/openFile/README.md) | [Análisis](../../../analysis/use-cases/openFile/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/openFile/README.md) | [Pruebas](../../../implementation/use-cases/openFile/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/openFile/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `FilesController.get`, `batchGet` | controlador | `src/modules/files/files.controller.ts` |
| `FilesService.get`, `batchGet`, `find` | servicio | `src/modules/files/files.service.ts` |
| `FileStateService.wasDeleted` | servicio | `src/modules/files/file-state.service.ts` |
| `IncludeQuerySchema`, `BatchGetSchema` | esquema | `src/shared/http/api.schemas.ts` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `GET /v1/files/{uuid}` | `uuid`, `include` | `200` con el archivo | `400`, `404`, `410 file_deleted` |
| `POST /v1/files/batch/get` | hasta 500 `uuids`, `include` | `200`: `items`, `not_found` | `400` |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `file_manager.file`, `attachment` | lectura |
| `operations.deleted_record` | lectura, cuando no hay archivo |
