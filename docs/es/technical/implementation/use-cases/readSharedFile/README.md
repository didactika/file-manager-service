---
id: UC-005
name: readSharedFile
title: Leer un archivo con un permiso
status: draft
origin: code
sourceOfTruth: code
---

# UC-005 Leer un archivo con un permiso — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/readSharedFile/README.md) | [Análisis](../../../analysis/use-cases/readSharedFile/README.md) | [Diseño](../../../design/use-cases/readSharedFile/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/readSharedFile/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/readSharedFile/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `GrantsController.redeem` | controlador | `src/modules/grants/grants.controller.ts:98` | sí |
| `GrantsService.redeem` | servicio | `src/modules/grants/grants.service.ts:249` | sí |
| Contador condicional | SQL | `src/modules/grants/grants.service.ts:141` | sí |
| `OperationsService.metrics` (permisos rechazados) | servicio | `src/modules/operations/operations.service.ts:71` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "gives a read grant that works for its uses and then answers 410" | flujo principal, A3 | `tests/integration/api-flow.spec.ts:342` |
| "stops a revoked grant at once" | A3 | `tests/integration/api-flow.spec.ts:375` |
| "signs addresses that serve the content, when it can" | paso 3 | `tests/support/provider-harness.ts:136` |
| "encodes, describes, offers renditions and signs reading addresses" | paso 3 | `tests/providers/bunny.spec.ts:94` |
