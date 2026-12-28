---
id: UC-006
name: keepAttachments
title: Guardar los adjuntos de un archivo
actor: Application
package: Attachments
status: draft
origin: code
sourceOfTruth: code
requirement: RF-009
entryPoints: "GET /v1/files/:uuid/attachments, POST /v1/files/:uuid/attachments/batch, GET /v1/files/:uuid/attachments/:kind/:key, PUT /v1/files/:uuid/attachments/:kind/:key, DELETE /v1/files/:uuid/attachments/:kind/:key"
includes: 
extends: 
---

# UC-006 Guardar los adjuntos de un archivo

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../use-case-overview.svg) | **Requisitos** | [Análisis](../../../analysis/use-cases/keepAttachments/README.md) | [Diseño](../../../design/use-cases/keepAttachments/README.md) | [Implementación](../../../implementation/use-cases/keepAttachments/README.md) | [Pruebas](../../../implementation/use-cases/keepAttachments/README.md#pruebas) |

## Información del caso de uso

| Campo | Valor |
| --- | --- |
| Actor | Aplicación |
| Paquete | Adjuntos |
| Objetivo | Guardar, leer y borrar los archivos pequeños que acompañan a un archivo, como subtítulos y miniaturas, sin sobrescribir lo que no se quería. |
| Tipo | Primario, esencial |
| Nivel | Objetivo de usuario |
| Requisito | RF-009 |
| Entidades del dominio | Adjunto, Archivo, Evento |

## Contexto

Un vídeo tiene subtítulos en varios idiomas; un documento tiene una miniatura. Estos archivos pequeños pertenecen a su archivo y viven en el mismo proveedor. Varios escritores pueden tocar el mismo adjunto, así que cada escritura puede decir lo que espera encontrar: nada (`If-None-Match: *`) o la versión que leyó (`If-Match` con su huella).

## Precondiciones

- La aplicación tiene `files:read` para leer y `attachments:write` para escribir y borrar, y puede ver la biblioteca del archivo.
- El módulo del proveedor ofrece `attachments`.

## Postcondiciones

- Éxito: el contenido está en el proveedor y su ficha aquí con el SHA-256 del contenido; se escribe `attachment_stored` o `attachment_removed` con el cambio; la acción queda en el registro de auditoría.
- Fallo: un adjunto cuya condición no se cumple se queda como estaba.

## Flujo principal

| Paso | Actor | Sistema |
| --- | --- | --- |
| 1 | Guarda un adjunto de un archivo: tipo, clave, tipo de medio, contenido en UTF-8 o base64, etiqueta, idioma y origen, con `If-None-Match: *` o `If-Match` (`PUT /v1/files/{uuid}/attachments/{kind}/{key}`). | Comprueba el archivo, la capacidad del módulo, el tamaño (como mucho 5 MiB una vez decodificado) y la condición contra el adjunto guardado ahora. |
| 2 |  | Escribe el contenido en el proveedor. |
| 3 |  | En una transacción guarda la ficha con el SHA-256 del contenido y escribe `attachment_stored` cuando cambió el contenido, el origen o el idioma. |
| 4 |  | Responde `201` si se creó o `200` si se sustituyó, con la ficha y su `ETag`. |
| 5 | Lista los adjuntos de un archivo, si quiere de un solo tipo, o lee uno: su ficha con `Accept: application/json`, su contenido en otro caso (`GET /v1/files/{uuid}/attachments[/{kind}/{key}]`). | Responde las fichas desde la base de datos, o el contenido leído en el proveedor, con la huella como `ETag`. |
| 6 | Borra un adjunto, si quiere con `If-Match` (`DELETE /v1/files/{uuid}/attachments/{kind}/{key}`). | Lo borra en el proveedor, después la ficha, escribe `attachment_removed` y responde `204`. |

## Flujos alternativos

| ID | Empieza en el paso | Condición | Comportamiento | Termina |
| --- | --- | --- | --- | --- |
| A1 | 1 | La condición no se cumple. | Responde `412 precondition_failed`; no se escribe nada. | Fin |
| A2 | 1 | Hasta 64 adjuntos de un archivo a la vez (`POST /v1/files/{uuid}/attachments/batch`). | Informa de cada elemento cuya condición falla como `precondition_failed` y guarda los demás con una escritura cada uno en el proveedor y una transacción aquí; el mismo `kind/key` dos veces responde `400`. | Fin |
| A3 | 1 | El contenido supera 5 MiB. | Responde `422 attachment_too_large`. | Fin |
| A4 | 1 | El módulo no guarda adjuntos, o no de este tipo. | Responde `501 not_supported`, o `422 attachment_kind_not_supported`. | Fin |
| A5 | 5, 6 | No existe ese adjunto. | Responde `404`. | Fin |

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-011 | Una escritura con `If-None-Match: *` solo ocurre si no existe ninguno, una con `If-Match` solo si la huella es esa; un adjunto ocupa como mucho 5 MiB. |
| RN-005 | Cada cambio escribe su evento en la misma transacción. |

## Especificación

Fuente de verdad del comportamiento: [specification.puml](./specification.puml)

![Especificación](./specification.svg)
