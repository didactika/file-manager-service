---
id: UC-020
name: orderGrantRevocation
title: Pedir por el bus la revocación de permisos de lectura
actor: OrderingService
package: Orders
status: draft
origin: code
sourceOfTruth: code
requirement: RF-017
entryPoints: "{namespace}.revoke_read_grant, REVOKE_READ_GRANT"
includes: 
extends: 
---

# UC-020 Pedir por el bus la revocación de permisos de lectura

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/orderGrantRevocation/README.md) | [Diseño](../../../design/use-cases/orderGrantRevocation/README.md) | [Implementación](../../../implementation/use-cases/orderGrantRevocation/README.md) | [Pruebas](../../../implementation/use-cases/orderGrantRevocation/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Servicio que ordena |
| Paquete | Órdenes |
| Objetivo | Anular los permisos de lectura que obtuvo una orden anterior en cuanto dejan de hacer falta. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-017 |
| Entidades del dominio | Orden, Permiso de lectura, Trabajo, Evento |

## Contexto

Un servicio que recibió permisos de lectura por el bus no tiene ninguna clave de la API para revocarlos. Nombra hasta 100 en una orden. Así solo puede revocar los emitidos a sus propias órdenes, firmadas con la misma clave.

## Precondiciones

- El publisher del servicio está en marcha y el subscriber lee `ORDER_QUEUE`, enlazada con la clave de enrutado `<EVENT_NAMESPACE>.revoke_read_grant`.
- Cuando `EVENT_SIGNATURE_CHECK` es `require`, la orden va firmada con una clave autorizada a firmar este tipo.

## Postcondiciones

- Éxito: los permisos nombrados del solicitante dejan de funcionar y la orden tiene una respuesta: `read_grant_revoked` o `read_grant_revocation_refused`.
- Fallo: una orden que no es de fiar, o que no nombra su petición y su solicitante, se confirma y se anota sin respuesta.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Publica `<EVENT_NAMESPACE>.revoke_read_grant` con `request`, `requester` y `grant`, o hasta 100 `grants`. | El subscriber comprueba la firma y valida la orden. |
| 2 |  | La guarda con la bandeja de entrada y encola un trabajo `REVOKE_READ_GRANT`. |
| 3 |  | En una transacción el worker revoca los permisos emitidos a ese solicitante y firmante en las bibliotecas a las que llega, conserva cuándo se revocó cada uno por primera vez y escribe `read_grant_revoked` con los revocados y los no encontrados. |
| 4 | Recibe `read_grant_revoked`. |  |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 1 | La orden no cumple su esquema pero nombra su petición y su solicitante. | Responde `read_grant_revocation_refused` con `invalid_order`. | Fin |
| A2 | 3 | Ningún permiso nombrado se emitió al solicitante. | Escribe `read_grant_revocation_refused` con `grant_not_found`. | Fin |
| A3 | 3 | El trabajo agota los intentos. | Escribe `read_grant_revocation_refused` con `retries_exhausted`. | Fin |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-016 | Una orden se ejecuta y se responde una sola vez, por muchas veces que se entregue o que se ejecute su trabajo. |
| RN-018 | Un trabajo que agota sus intentos responde a su orden con `retries_exhausted`. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
