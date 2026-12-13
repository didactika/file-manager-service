---
id: UC-005
name: readSharedFile
title: Leer un archivo con un permiso
status: draft
origin: code
sourceOfTruth: code
---

# UC-005 Leer un archivo con un permiso — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/readSharedFile/README.md) | [Análisis](../../../analysis/use-cases/readSharedFile/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/readSharedFile/README.md) | [Pruebas](../../../implementation/use-cases/readSharedFile/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/readSharedFile/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `GrantsController.redeem` | controlador | `src/modules/grants/grants.controller.ts` |
| `GrantsService.redeem` | servicio | `src/modules/grants/grants.service.ts` |
| `StorageProvider.signedReadUrl`, `read` | módulo de proveedor | `src/modules/providers/core/storage-provider.ts` |
| `AuditService.record` | servicio | `src/modules/audit/audit.service.ts` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `GET /v1/content/{token}` | el token de la dirección | `302` con `Location`, o `200` con el contenido | `404`, `410 grant_revoked`, `410 grant_expired`, `410 grant_exhausted`, `502 provider_error` |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `file_manager.access_grant` | actualización de `uses` (condicional), lectura |
| `operations.audit_log` | inserción (`redeem_grant`, resultado `ok` o el motivo) |
