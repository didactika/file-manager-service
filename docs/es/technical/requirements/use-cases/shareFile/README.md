---
id: UC-004
name: shareFile
title: Compartir un archivo con un permiso de lectura
actor: Application
package: Sharing
status: draft
origin: code
sourceOfTruth: code
requirement: RF-007
entryPoints: "POST /v1/files/:uuid/grants, GET /v1/grants/:uuid, DELETE /v1/grants/:uuid"
includes: 
extends: 
---

# UC-004 Compartir un archivo con un permiso de lectura

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/shareFile/README.md) | [Diseño](../../../design/use-cases/shareFile/README.md) | [Implementación](../../../implementation/use-cases/shareFile/README.md) | [Pruebas](../../../implementation/use-cases/shareFile/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Aplicación |
| Paquete | Compartición |
| Objetivo | Dejar que otro sistema lea una variante de un archivo durante un tiempo, sin darle ninguna credencial. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-007 |
| Entidades del dominio | Permiso de lectura, Archivo, Variante |

## Contexto

Otro sistema, como un reproductor o un servicio que procesa contenidos, necesita leer un archivo. La aplicación no le da una clave del servicio ni una dirección del proveedor; pide un permiso de lectura: una dirección del servicio que caduca, que se puede limitar a un número de usos y que se puede revocar.

## Precondiciones

- La aplicación tiene `grants:create` y puede ver la biblioteca del archivo.
- El archivo está en `available`.

## Postcondiciones

- Éxito: existe un permiso con el SHA-256 de su token, su variante, caducidad, usos permitidos y creador; su dirección se ha respondido una vez y no se vuelve a mostrar; la acción queda en el registro de auditoría.
- Fallo: no se escribe ningún permiso.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Pide un permiso de lectura de un archivo, con una variante (`original` por omisión), una duración y un número de usos (`POST /v1/files/{uuid}/grants`). | Comprueba que el archivo es visible y está en `available`. |
| 2 |  | Para una variante distinta de `original`, pide al proveedor las variantes del archivo y comprueba que existe. |
| 3 |  | Crea un token de 256 bits aleatorios y guarda solo su SHA-256, con una caducidad de como mucho `READ_GRANT_MAX_SECONDS`, los usos permitidos y quién lo creó. |
| 4 |  | Responde `201` con el `uuid` del permiso y su dirección `<PUBLIC_BASE_URL>/v1/content/<token>`. |
| 5 | Da la dirección al otro sistema. |  |
| 5b | Consulta el estado de un permiso cuando lo necesita (`GET /v1/grants/{uuid}`). | Responde su estado, variante, caducidad y usos, nunca su dirección. |
| 6 | Revoca el permiso cuando ya no hace falta (`DELETE /v1/grants/{uuid}`). | Lo marca como revocado; deja de funcionar en ese momento y responde `204`. |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 1 | El contenido del archivo no ha llegado. | Responde `409 file_not_available`. | Fin |
| A2 | 2 | El archivo no tiene esa variante. | Responde `404`. | Fin |
| A3 | 1 | La duración pedida supera el máximo. | La acorta a `READ_GRANT_MAX_SECONDS`. | Paso 3 |
| A4 | 6 | Ningún permiso tiene ese `uuid`, o su archivo está en una biblioteca que la identidad no puede ver. | Responde `404`. | Fin |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-008 | Un permiso solo funciona mientras no está revocado, no ha caducado y le quedan usos; solo se guarda el SHA-256 de su token. |
| RN-009 | Un permiso dura como mucho `READ_GRANT_MAX_SECONDS`. |
| RN-010 | Un permiso solo se emite para un archivo disponible y una variante que el proveedor tiene. |
| RN-023 | Para `audio`, se lee la variante con audio más ligera que el proveedor sirve en ese momento; la que falla se pasa por alto. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
