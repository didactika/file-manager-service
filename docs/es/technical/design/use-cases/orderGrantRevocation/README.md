---
id: UC-020
name: orderGrantRevocation
title: Pedir por el bus la revocación de permisos de lectura
status: draft
origin: code
sourceOfTruth: code
---

# UC-020 Pedir por el bus la revocación de permisos de lectura — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/orderGrantRevocation/README.md) | [Análisis](../../../analysis/use-cases/orderGrantRevocation/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/orderGrantRevocation/README.md) | [Pruebas](../../../implementation/use-cases/orderGrantRevocation/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/orderGrantRevocation/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `OrderSubscriberService` | consumidor de órdenes | `src/modules/orders/order-subscriber.service.ts` |
| `RevokeReadGrantRunner` | ejecutor de trabajos | `src/modules/grants/revoke-read-grant.runner.ts` |
| `GrantsService.revokeOwned` | servicio | `src/modules/grants/grants.service.ts` |
| `OrderAnswers` | servicio | `src/modules/orders/order-answers.ts` |
| `RevokeReadGrantOrderSchema` | esquema | `src/modules/orders/order.schemas.ts` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `<EVENT_NAMESPACE>.revoke_read_grant` | `request`, `requester`, `grant` o `grants` | `read_grant_revoked` | `read_grant_revocation_refused` |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `resilientmq.inbox_events` | inserción |
| `operations.process_queue` | inserción de `REVOKE_READ_GRANT` |
| `file_manager.access_grant` | actualización de `revoked_at` |
| `operations.order_answer`, `resilientmq.outbox_events` | inserción de la respuesta |
