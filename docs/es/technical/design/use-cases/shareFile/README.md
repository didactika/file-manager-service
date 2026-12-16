---
id: UC-004
name: shareFile
title: Compartir un archivo con un permiso de lectura
status: draft
origin: code
sourceOfTruth: code
---

# UC-004 Compartir un archivo con un permiso de lectura — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/shareFile/README.md) | [Análisis](../../../analysis/use-cases/shareFile/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/shareFile/README.md) | [Pruebas](../../../implementation/use-cases/shareFile/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/shareFile/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `GrantsController.create`, `revoke` | controlador | `src/modules/grants/grants.controller.ts` |
| `GrantsService.create`, `renditionsOf`, `issue`, `revoke` | servicio | `src/modules/grants/grants.service.ts` |
| `StorageProvider.renditions` | módulo de proveedor | `src/modules/providers/core/storage-provider.ts` |
| `HashUtils.token`, `sha256` | utilidad | `src/shared/utils/hash.utils.ts` |
| `GrantCreateSchema` | esquema | `src/shared/http/api.schemas.ts` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `POST /v1/files/{uuid}/grants` | `rendition`, `expires_in_seconds` (al menos 60), `max_uses` (de 1 a 1.000.000 o null) | `201` con `uuid`, `file_uuid`, `rendition`, `url`, `expires_at`, `max_uses`, `uses` | `400`, `404`, `409 file_not_available`, `502` |
| `DELETE /v1/grants/{uuid}` | nada | `204` | `404` |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `file_manager.access_grant` | inserción; actualización de `revoked_at` |
| `file_manager.file` | lectura |
| `operations.audit_log` | inserción |
