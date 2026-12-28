---
id: UC-019
name: orderAttachmentContent
title: Pedir por el bus el contenido de un adjunto
actor: OrderingService
package: Orders
status: draft
origin: code
sourceOfTruth: code
requirement: RF-016
entryPoints: "{namespace}.read_attachment, READ_ATTACHMENT"
includes: 
extends: 
---

# UC-019 Pedir por el bus el contenido de un adjunto

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/orderAttachmentContent/README.md) | [Diseño](../../../design/use-cases/orderAttachmentContent/README.md) | [Implementación](../../../implementation/use-cases/orderAttachmentContent/README.md) | [Pruebas](../../../implementation/use-cases/orderAttachmentContent/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Servicio que ordena |
| Paquete | Órdenes |
| Objetivo | Obtener el texto de un adjunto, como un subtítulo, enviando un mensaje. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-016 |
| Entidades del dominio | Orden, Adjunto, Archivo, Trabajo, Evento |

## Contexto

Un servicio que trabaja desde el bus, por ejemplo uno que traduce un subtítulo escrito por una persona, necesita su contenido. No tiene ninguna clave de la API: publica una orden y recibe el contenido en la respuesta.

## Precondiciones

- El publisher del servicio está en marcha y el subscriber lee `ORDER_QUEUE`, enlazada con la clave de enrutado `<EVENT_NAMESPACE>.read_attachment`.
- Cuando `EVENT_SIGNATURE_CHECK` es `require`, la orden va firmada con una clave autorizada a firmar este tipo.

## Postcondiciones

- Éxito: la orden tiene exactamente una respuesta: `attachment_read`, con la ficha y el contenido, o `attachment_read_refused` con `reason_code`.
- Fallo: una orden que no es de fiar, o que no nombra su petición, su solicitante y su archivo, se confirma y se anota sin respuesta.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Publica `<EVENT_NAMESPACE>.read_attachment` con `request`, `requester`, el archivo y el adjunto: su tipo y su clave o su idioma, y opcionalmente su origen. | El subscriber comprueba la firma y valida la orden contra su esquema. |
| 2 |  | La guarda con la bandeja de entrada y encola un trabajo `READ_ATTACHMENT`. |
| 3 |  | El worker comprueba que la orden aún no tiene respuesta, elige el adjunto y lee su contenido en el proveedor. |
| 4 |  | Escribe `attachment_read` con la ficha y el contenido como texto, con un `uuid` derivado de la orden. |
| 5 | Recibe `attachment_read`. |  |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 1 | La orden no cumple su esquema pero nombra su petición, su solicitante y su archivo. | Responde `attachment_read_refused` con `invalid_order`. | Fin |
| A2 | 3 | No está el archivo o el adjunto. | Escribe `attachment_read_refused` con `file_not_found` o `attachment_not_found`. | Fin |
| A3 | 3 | El contenido supera 1 MiB, no cabe en un mensaje o no es texto en UTF-8. | Escribe `attachment_read_refused` con `attachment_too_large` o `attachment_not_text`. | Fin |
| A4 | 3 | El proveedor no puede dar ahora el contenido. | La cola vuelve a probar el trabajo; cuando agota los intentos, escribe `attachment_read_refused` con `retries_exhausted`. | Paso 3 |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-016 | Una orden se ejecuta y se responde una sola vez, por muchas veces que se entregue o que se ejecute su trabajo. |
| RN-018 | Un trabajo que agota sus intentos responde a su orden con `retries_exhausted`. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
