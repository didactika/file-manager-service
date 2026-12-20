---
id: UC-004
name: shareFile
title: Compartir un archivo con un permiso de lectura
status: draft
origin: code
sourceOfTruth: code
---

# UC-004 Compartir un archivo con un permiso de lectura — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/shareFile/README.md) | [Análisis](../../../analysis/use-cases/shareFile/README.md) | [Diseño](../../../design/use-cases/shareFile/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/shareFile/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/shareFile/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `GrantsController.create` | controlador | `src/modules/grants/grants.controller.ts:31` | sí |
| `GrantsController.revoke` | controlador | `src/modules/grants/grants.controller.ts:57` | sí |
| `GrantsService.create` | servicio | `src/modules/grants/grants.service.ts:70` | sí |
| `GrantsService.issue` | servicio | `src/modules/grants/grants.service.ts:141` | sí |
| `GrantsService.revoke` | servicio | `src/modules/grants/grants.service.ts:167` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "gives a read grant that works for its uses and then answers 410" | flujo principal, RN-008 | `tests/integration/api-flow.spec.ts:342` |
| "stops a revoked grant at once" | paso 6 | `tests/integration/api-flow.spec.ts:375` |
| "encodes, describes, offers renditions and signs reading addresses" | paso 2 | `tests/providers/bunny.spec.ts:94` |
| "answers every operation as the contract describes" | contratos | `tests/contract/openapi.spec.ts:56` |
