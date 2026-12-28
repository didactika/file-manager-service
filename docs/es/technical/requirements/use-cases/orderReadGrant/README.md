---
id: UC-010
name: orderReadGrant
title: Pedir un permiso de lectura por el bus
actor: OrderingService
package: Orders
status: draft
origin: code
sourceOfTruth: code
requirement: RF-013
entryPoints: "{namespace}.issue_read_grant, ISSUE_READ_GRANT"
includes: 
extends: 
---

# UC-010 Pedir un permiso de lectura por el bus

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/orderReadGrant/README.md) | [Diseño](../../../design/use-cases/orderReadGrant/README.md) | [Implementación](../../../implementation/use-cases/orderReadGrant/README.md) | [Pruebas](../../../implementation/use-cases/orderReadGrant/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Servicio que ordena |
| Paquete | Órdenes |
| Objetivo | Obtener un permiso de lectura de un archivo enviando un mensaje, y recibir una sola respuesta por muchas veces que se entregue el mensaje. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-013 |
| Entidades del dominio | Orden, Permiso de lectura, Archivo, Variante, Trabajo, Evento |

## Contexto

Un servicio que procesa archivos, por ejemplo uno que necesita el audio de un vídeo, trabaja desde el bus de mensajes y no tiene ninguna clave de la API. Publica una orden y espera la respuesta: el permiso con una dirección que solo él puede abrir, o un rechazo que dice por qué y si volver a pedirlo puede funcionar.

## Precondiciones

- El publisher del servicio está en marcha, y el subscriber lee `ORDER_QUEUE`, enlazada a `EVENT_EXCHANGE` con la clave de enrutado `<EVENT_NAMESPACE>.issue_read_grant`.
- Cuando `EVENT_SIGNATURE_CHECK` es `require`, la orden viene firmada por una clave de `EVENT_TRUSTED_KEYS_FILE` que puede firmar este tipo.

## Postcondiciones

- Éxito: la orden tiene exactamente una respuesta: `read_grant_issued` con el permiso y su dirección, sellada para el solicitante cuando se conoce su clave, o `read_grant_refused` con `reason_code` y `retryable`; el permiso y su respuesta se escriben en la misma transacción.
- Fallo: una orden que no es de confianza o no sigue su esquema se confirma y se registra, sin respuesta.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Publica `<EVENT_NAMESPACE>.issue_read_grant` con `request`, su espacio de nombres como `requester`, el archivo, la variante (o `audio`) y, si quiere, `expires_in_seconds` y `max_uses`. | El subscriber comprueba la firma según `EVENT_SIGNATURE_CHECK`, abre los campos sellados y valida la orden contra su esquema. |
| 2 |  | La guarda a través de la bandeja de entrada por su identificador de mensaje y encola un trabajo `ISSUE_READ_GRANT`, identificado por el `uuid` de la orden, con prioridad 50. |
| 3 |  | El worker comprueba que la orden aún no tiene respuesta y busca el archivo con la identidad de la orden: `order:<signer>`, u `order:<requester>` si no venía firmada. |
| 4 |  | Para `audio`, elige la variante más ligera con audio que se pueda leer, leyendo un byte de cada una desde la más ligera; para otra variante, comprueba que el archivo la tiene. |
| 5 |  | En una transacción emite el permiso con un `uuid` derivado de la orden y escribe `read_grant_issued` con un `uuid` derivado de la orden, con `grant.url` sellado para el solicitante cuando `EVENT_RECIPIENT_KEYS_FILE` tiene su clave. |
| 6 | Recibe `read_grant_issued`, abre la dirección sellada y lee el archivo con ella (UC-005). |  |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 1 | La firma es errónea, o falta cuando se exige, o la orden no nombra su petición, su solicitante y su archivo. | La confirma y la anota, no la reintenta nunca y no responde. Una orden que los nombra y no cumple su esquema por otra cosa se responde con `read_grant_refused` e `invalid_order`. | Fin |
| A2 | 2 | Guardar la orden falla. | La orden va a `ORDER_RETRY_QUEUE` (`<ORDER_QUEUE>.retry` por defecto) y, tras `ORDER_MAX_ATTEMPTS`, a `ORDER_DEAD_LETTER_QUEUE` (`<ORDER_QUEUE>.dead` por defecto). | Fin |
| A3 | 2 | La misma orden llega otra vez, o su trabajo se vuelve a ejecutar. | La bandeja de entrada no hace nada dos veces, el trabajo no se encola dos veces y un trabajo que encuentra la respuesta se detiene. | Fin |
| A4 | 3 | El archivo no existe, o su contenido no va a llegar (`failed` o `expired`). | Escribe `read_grant_refused` con `file_not_found` o `file_not_available`. Mientras el archivo está en `pending_upload` o `processing`, el trabajo espera y vuelve a mirar cada `ORDER_PENDING_RETRY_MS`. | Fin |
| A5 | 4 | Ninguna variante tiene audio, o la variante nombrada no existe. | Escribe `read_grant_refused` con `no_audio` o `rendition_not_found`. | Fin |
| A6 | 4 | El proveedor no puede indicar las variantes ahora. | La cola vuelve a probar el trabajo. | Paso 3 |
| A7 | 3 | El trabajo agota sus intentos. | Escribe `read_grant_refused` con `retries_exhausted` (`retryable: true`) si la orden aún no tiene respuesta. | Fin |
| A8 | 4 | Para `audio`, el proveedor lista una variante que no puede servir en ese momento. | La pasa por alto y prueba la siguiente más ligera; si no se puede leer ninguna, da la más ligera. | Paso 5 |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-010 | Un permiso solo se emite para un archivo disponible y una variante que el proveedor tiene. |
| RN-016 | Una orden se ejecuta y se responde una sola vez, por muchas veces que se entregue o se ejecute su trabajo. |
| RN-018 | Un trabajo que agota sus intentos responde su orden con `retries_exhausted`. |
| RN-022 | La dirección de un permiso viaja sellada para su solicitante cuando el servicio tiene la clave del solicitante. |
| RN-023 | Para `audio`, se lee la variante con audio más ligera que el proveedor sirve en ese momento; la que falla se pasa por alto. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
