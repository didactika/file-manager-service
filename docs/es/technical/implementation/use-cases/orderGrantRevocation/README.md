---
id: UC-020
name: orderGrantRevocation
title: Pedir por el bus la revocación de permisos de lectura
status: draft
origin: code
sourceOfTruth: code
---

# UC-020 Pedir por el bus la revocación de permisos de lectura — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/orderGrantRevocation/README.md) | [Análisis](../../../analysis/use-cases/orderGrantRevocation/README.md) | [Diseño](../../../design/use-cases/orderGrantRevocation/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/orderGrantRevocation/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/orderGrantRevocation/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `OrderSubscriberService` | consumidor de órdenes | `src/modules/orders/order-subscriber.service.ts:44` | sí |
| `RevokeReadGrantRunner` | ejecutor de trabajos | `src/modules/grants/revoke-read-grant.runner.ts:26` | sí |
| `GrantsService.revokeOwned` | servicio | `src/modules/grants/grants.service.ts:196` | sí |
| `OrderAnswers.answer` | servicio | `src/modules/orders/order-answers.ts:110` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "revokes with revoke_read_grant only the grants an order of the same requester, signed alike, was issued, once, and keeps when each was first revoked" | pasos 1–4 | `tests/integration/orders.spec.ts:539` |
| "refuses a revoke_read_grant that names nothing it may revoke with grant_not_found, and one that does not follow its schema with invalid_order" | A1, A2 | `tests/integration/orders.spec.ts:607` |
