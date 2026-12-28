---
id: UC-005
name: readSharedFile
title: Leer un archivo con un permiso
actor: OtherSystem
package: Sharing
status: draft
origin: code
sourceOfTruth: code
requirement: RF-008
entryPoints: "GET /v1/content/:token, HEAD /v1/content/:token"
includes: 
extends: 
---

# UC-005 Leer un archivo con un permiso

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/readSharedFile/README.md) | [Diseño](../../../design/use-cases/readSharedFile/README.md) | [Implementación](../../../implementation/use-cases/readSharedFile/README.md) | [Pruebas](../../../implementation/use-cases/readSharedFile/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Otro sistema |
| Paquete | Compartición |
| Objetivo | Leer el contenido de un archivo con la dirección de un permiso de lectura y nada más. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-008 |
| Entidades del dominio | Permiso de lectura, Archivo, Variante, Entrada de auditoría |

## Contexto

El otro sistema recibió una dirección de una aplicación. No tiene ninguna clave del servicio ni ninguna credencial del proveedor: el token de la dirección es la única prueba de que puede leer. El servicio le deja leer mientras el permiso lo permita, y lo envía al proveedor en lugar de servir los bytes siempre que el proveedor puede firmar una dirección.

## Precondiciones

- El otro sistema tiene la dirección `<PUBLIC_BASE_URL>/v1/content/<token>` de un permiso.

## Postcondiciones

- Éxito: se cuenta un uso del permiso y se escribe en el registro de auditoría; el otro sistema se redirige a una dirección del proveedor firmada durante `READ_URL_SECONDS`, o recibe el contenido.
- Fallo: no se cuenta ningún uso; el rechazo se escribe en el registro de auditoría y se cuenta en las métricas.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Abre la dirección del permiso (`GET /v1/content/{token}`), sin ninguna otra credencial. | Comprueba la forma del token, que el permiso está activo y que su archivo está `available`. |
| 2 |  | Si el módulo puede firmar, firma una dirección del proveedor para la variante del permiso, que dura `READ_URL_SECONDS` y nunca más que el permiso. |
| 3 |  | Cuenta un uso con una sola sentencia condicional que exige que el permiso no esté revocado ni caducado y que le queden usos, lo escribe en el registro de auditoría y responde `302`. |
| 4 | Lee el contenido en el proveedor. |  |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 2 | El módulo no puede firmar una dirección. | Abre el contenido en el proveedor, cuenta el uso y lo transmite con `200`, o `206` para un rango de bytes, cortado cuando el permiso caduca o se revoca. | Fin |
| A2 | 1 | Ningún permiso tiene este token. | Responde `404`. | Fin |
| A3 | 1 | El permiso se revocó, ha caducado o no le quedan usos, o su archivo ya no está `available`. | Responde `410 grant_gone` con el motivo y escribe el rechazo en el registro de auditoría. | Fin |
| A4 | 1 | El otro sistema pregunta con `HEAD`. | Responde el tipo de medio y el tamaño con las mismas comprobaciones, sin contar ningún uso. | Fin |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-008 | Un permiso solo funciona mientras no está revocado, no ha caducado y le quedan usos; su uso se cuenta en una sola sentencia condicional. |
| RN-009 | La dirección del proveedor a la que lleva dura `READ_URL_SECONDS`. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
