---
id: UC-014
name: refreshFile
title: Actualizar un archivo desde su proveedor
status: draft
origin: code
sourceOfTruth: code
---

# UC-014 Actualizar un archivo desde su proveedor — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/refreshFile/README.md) | [Análisis](../../../analysis/use-cases/refreshFile/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/refreshFile/README.md) | [Pruebas](../../../implementation/use-cases/refreshFile/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/refreshFile/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `FilesController.refresh` | controlador | `src/modules/files/files.controller.ts` |
| `FilesService.refresh` | servicio | `src/modules/files/files.service.ts` |
| `FileStateService.apply` | servicio | `src/modules/files/file-state.service.ts` |
| `StorageProvider.stat` | módulo de proveedor | `src/modules/providers/` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `POST /v1/files/{uuid}/refresh` | nada | `200` con el archivo | `404`, `410 file_deleted`, `502` |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `file_manager.file` | lectura, actualización o borrado |
| `resilientmq.outbox_events` | inserción del hecho del cambio |
