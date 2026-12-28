---
id: UC-011
name: orderAttachment
title: Pedir un adjunto por el bus
actor: OrderingService
package: Orders
status: draft
origin: code
sourceOfTruth: code
requirement: RF-014
entryPoints: "{namespace}.store_attachment, STORE_ATTACHMENT"
includes: 
extends: 
---

# UC-011 Pedir un adjunto por el bus

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/orderAttachment/README.md) | [Diseño](../../../design/use-cases/orderAttachment/README.md) | [Implementación](../../../implementation/use-cases/orderAttachment/README.md) | [Pruebas](../../../implementation/use-cases/orderAttachment/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Servicio que ordena |
| Paquete | Órdenes |
| Objetivo | Guardar un adjunto de un archivo enviando un mensaje, sin sustituir lo que escribió una persona salvo que la orden lo diga. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-014 |
| Entidades del dominio | Orden, Adjunto, Archivo, Trabajo, Evento |

## Contexto

Un servicio que produce adjuntos, como subtítulos o miniaturas que genera un programa, los envía por el bus. Una persona puede haber escrito o corregido el mismo adjunto entretanto, así que la orden dice qué hacer con un adjunto que ya existe: sustituirlo siempre, solo si se generó, o nunca.

## Precondiciones

- El subscriber lee `ORDER_QUEUE`, enlazada con la clave de enrutado `<EVENT_NAMESPACE>.store_attachment`.
- Cuando `EVENT_SIGNATURE_CHECK` es `require`, la orden viene firmada por una clave que puede firmar este tipo.

## Postcondiciones

- Éxito: la orden tiene exactamente una respuesta: `attachment_stored`, con `request` y `requester`, escrita con la ficha en la misma transacción, o `attachment_refused` con `reason_code` y `retryable`.
- Fallo: una orden que no es de confianza, o cuya petición, solicitante, archivo o nombres del adjunto no son válidos, se confirma y se registra sin respuesta.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Publica `<EVENT_NAMESPACE>.store_attachment` con `request`, `requester`, el archivo, el adjunto (tipo, clave, tipo de medio, contenido, codificación, etiqueta, idioma, origen) y `replace` (`always`, `generated_only` o `never`). | El subscriber comprueba la firma y valida la orden contra su esquema. |
| 2 |  | La guarda a través de la bandeja de entrada y encola un trabajo `STORE_ATTACHMENT`, identificado por el `uuid` de la orden, con prioridad 50. |
| 3 |  | El worker comprueba que la orden aún no tiene respuesta, lee el adjunto guardado ahora y decide según `replace`: escribir sin condición (`always`), con `If-None-Match: *` si no hay ninguno, o con `If-Match` y su huella si el que hay se generó (`generated_only`). |
| 4 |  | Escribe el contenido en el proveedor y, en una transacción, guarda la ficha y escribe `attachment_stored` con `request` y `requester` con un `uuid` derivado de la orden. |
| 5 | Recibe `attachment_stored`. |  |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 1 | Solo el adjunto de la orden no es válido; su petición, solicitante, archivo y nombres del adjunto sí lo son. | El subscriber responde en ese momento con `attachment_refused` e `invalid_attachment`. | Fin |
| A2 | 1 | La orden no es de fiar, o no nombra su petición, su solicitante y su archivo. | La confirma y la anota, sin respuesta. Una orden que los nombra y no es válida fuera de su adjunto se responde con `attachment_refused` e `invalid_order`. | Fin |
| A3 | 3 | `replace` es `never` y ya existe uno, o `generated_only` y lo escribió una persona. | Escribe `attachment_refused` con `exists` o `manual_exists`. | Fin |
| A3b | 3 | El adjunto guarda una escritura pedida después de la orden, por `fired_at` (otra orden o la API). | Escribe `attachment_refused` con `superseded`, diga lo que diga `replace`. | Fin |
| A4 | 4 | Alguien cambia el adjunto entre la decisión y la escritura. | La escritura se rechaza por su condición y la decisión se toma otra vez sobre lo que hay ahora, hasta tres veces; después la cola vuelve a probar el trabajo. | Paso 3 |
| A5 | 3 | El archivo no existe, o la API rechaza el adjunto (tamaño, tipo). | Escribe `attachment_refused` con `file_not_found` o `invalid_attachment`. | Fin |
| A6 | 4 | El proveedor no puede guardarlo ahora. | La cola vuelve a probar el trabajo; cuando agota sus intentos, escribe `attachment_refused` con `retries_exhausted`. | Fin |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-011 | Una escritura con condición solo ocurre si la condición se cumple; un adjunto ocupa como mucho 5 MiB. |
| RN-016 | Una orden se ejecuta y se responde una sola vez, por muchas veces que se entregue o se ejecute su trabajo. |
| RN-017 | Una orden con `generated_only` nunca sustituye un adjunto escrito por una persona, ni siquiera uno escrito mientras se ejecuta la orden. |
| RN-018 | Un trabajo que agota sus intentos responde su orden con `retries_exhausted`. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
