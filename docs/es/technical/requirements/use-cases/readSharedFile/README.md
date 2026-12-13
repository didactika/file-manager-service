---
id: UC-005
name: readSharedFile
title: Leer un archivo con un permiso
actor: Other system
package: Sharing
status: draft
origin: code
sourceOfTruth: code
requirement: RF-008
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
| Paquete | Sharing |
| Objetivo | Leer el contenido de un archivo con la dirección de un permiso de lectura y nada más. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-008 |
| Entidades del dominio | ReadGrant, File, Rendition, AuditEntry |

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
| 1 | Abre la dirección del permiso (`GET /v1/content/{token}`), sin ninguna otra credencial. | Comprueba la forma del token y cuenta un uso con una sola sentencia condicional que exige que el permiso no esté revocado, no haya caducado y le queden usos. |
| 2 |  | Escribe el uso en el registro de auditoría. |
| 3 |  | Si el módulo puede firmar, responde `302` a una dirección del proveedor para la versión del permiso, firmada durante `READ_URL_SECONDS`. |
| 4 | Lee el contenido en el proveedor. |  |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 3 | El módulo no puede firmar una dirección. | Lee la versión en el proveedor y la envía como flujo con `200`, su tipo de medio y su tamaño. | Fin |
| A2 | 1 | Ningún permiso tiene este token. | Responde `404`. | Fin |
| A3 | 1 | El permiso está revocado, ha caducado o no le quedan usos. | Responde `410` con `grant_revoked`, `grant_expired` o `grant_exhausted`, y escribe el rechazo en el registro de auditoría. | Fin |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-008 | Un permiso solo funciona mientras no está revocado, no ha caducado y le quedan usos; su uso se cuenta en una sola sentencia condicional. |
| RN-009 | La dirección del proveedor a la que lleva dura `READ_URL_SECONDS`. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
