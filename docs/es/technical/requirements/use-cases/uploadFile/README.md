---
id: UC-002
name: uploadFile
title: Subir un archivo
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-003, RF-004
entryPoints: "POST /v1/libraries/:provider/:external_id/files, POST /v1/libraries/:provider/:external_id/files/upload, PUT /v1/uploads/:token, UPLOAD_VERIFICATION, PROVIDER_ORPHAN_CLEANUP"
includes: 
extends: 
---

# UC-002 Subir un archivo

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/uploadFile/README.md) | [Diseño](../../../design/use-cases/uploadFile/README.md) | [Implementación](../../../implementation/use-cases/uploadFile/README.md) | [Pruebas](../../../implementation/use-cases/uploadFile/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Aplicación |
| Paquete | Archivos |
| Objetivo | Guardar un archivo nuevo en el proveedor de una biblioteca, con el contenido yendo directamente al proveedor siempre que se pueda. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-003, RF-004 |
| Entidades del dominio | Archivo, Biblioteca, Subida, Carpeta, Trabajo, Evento |

## Contexto

Una aplicación tiene un vídeo, un audio o un documento que guardar. Pide al servicio un archivo y recibe un permiso para enviar el contenido directamente al proveedor, de modo que el contenido no pasa por los servidores de la aplicación ni, cuando el proveedor puede firmar, por el servicio. El archivo solo se puede usar cuando el proveedor tiene su contenido.

## Precondiciones

- La aplicación tiene el permiso `files:write` y puede ver la biblioteca.
- La biblioteca está registrada y sus credenciales funcionan.

## Postcondiciones

- Éxito: el archivo existe como `pending_upload` con su permiso de subida y se escribió `file_created`; cuando el proveedor tiene el contenido, el archivo pasa a `available` y se escribe `file_available` con hasta 16 variantes y sus adjuntos.
- Fallo: no se escribe ningún archivo si el proveedor no pudo reservarlo; un archivo cuyo contenido no llega a tiempo pasa a `expired`.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Pide un archivo en una biblioteca con su nombre y su tipo de medio y, si quiere, su tamaño, carpeta y metadatos (`POST /v1/libraries/{provider}/{external_id}/files`). | Abre la biblioteca con sus credenciales y valida la petición. |
| 2 |  | Escribe la fila del archivo, como `pending_upload` con su `expires_at` y su carpeta si es nueva, y encola el primer trabajo `UPLOAD_VERIFICATION`; después reserva el archivo en el proveedor y firma un permiso de subida. Si el módulo no puede firmar, el permiso es `PUT /v1/uploads/{token}` del servicio, con un token que solo se guarda como SHA-256. |
| 3 |  | En una transacción guarda dónde tiene el proveedor el archivo, su subida y `file_created`, y quita la marca de borrado que hubiera en el mismo lugar del proveedor. |
| 4 |  | Responde `201` con el archivo y el permiso: protocolo, dirección, cabeceras y caducidad. |
| 5 | Envía el contenido como dice el permiso. |  |
| 6 |  | Se entera de que llegó el contenido, por el final de una subida a través de él, por un aviso del proveedor o por el trabajo de comprobación; lee el estado en el proveedor, pasa el archivo a `available` y escribe `file_available`. |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 1 | La petición trae `source_url`. | Exige `copy_from_url` al módulo (si no, `501 not_supported`) y una dirección HTTPS de un servidor público o de `SOURCE_URL_ALLOWED_HOSTS`; pide al proveedor que la copie y no devuelve permiso. | Paso 3 |
| A2 | 1 | El tamaño declarado supera `PROXY_UPLOAD_MAX_BYTES` y el módulo no puede firmar. | Responde `422 upload_too_large`. | Fin |
| A3 | 5 | El permiso es una dirección del servicio. | Pasa el cuerpo al proveedor como un flujo a través de un contador que lo corta por encima de `PROXY_UPLOAD_MAX_BYTES` (`413 payload_too_large`), borra la subida y aplica el estado en ese momento. | Paso 6 |
| A4 | 5 | El token no existe o caducó, o el contenido ya llegó. | Responde `404`, o `409 file_already_available`. | Fin |
| A5 | 6 | El trabajo de comprobación aún no encuentra contenido. | Vuelve a esperar sin gastar un intento; pasado `expires_at`, `UPLOAD_VERIFICATION_MAX_HOURS` después de crearlo, quita lo que reservó el proveedor, pasa el archivo a `expired` y escribe `file_expired`. | Fin |
| A6 | 6 | El proveedor dice que no pudo recibir o preparar el contenido. | Pasa el archivo a `failed` y escribe `file_failed`. | Fin |
| A7 | 2 | El proveedor no puede reservar el archivo, o el proceso se detiene antes de terminar la fila. | Quita la fila y lo reservado; un trabajo `PROVIDER_ORPHAN_CLEANUP` quita lo que no se pudo quitar al momento. | Fin |
| A8 | 1 | La aplicación envía el archivo y sus campos en un solo formulario (`POST /v1/libraries/{provider}/{external_id}/files/upload`). | Crea el archivo y pasa el contenido al proveedor como flujo; si la subida falla, el archivo se borra. | Paso 6 |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-004 | Un archivo pasa a `available` solo cuando el proveedor dice que su contenido está listo. |
| RN-005 | Cada cambio escribe su evento en la misma transacción. |
| RN-012 | Crear un archivo en un lugar del proveedor quita la marca de borrado de ese lugar. |
| RN-020 | `source_url` debe ser HTTPS a un servidor público o a uno permitido. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
