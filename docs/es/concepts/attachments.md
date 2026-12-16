---
title: Adjuntos
summary: Subtítulos, miniaturas y otros archivos pequeños guardados junto a un archivo, cómo se nombran, dónde vive su contenido, cómo las escrituras condicionales protegen el trabajo de las personas, qué hace una orden con ellos y qué proveedores los guardan.
order: 50
---

Un *adjunto* es un archivo pequeño guardado junto a otro archivo: una pista de subtítulos de un vídeo, una miniatura, una transcripción. Cada uno pertenece a un archivo y se nombra por un *tipo* y una *clave*, como `caption/es-auto` o `thumbnail/default`. Su contenido se guarda en el proveedor, junto al contenido del archivo; el servicio guarda su *ficha*, el registro de lo que es.

## Qué contiene un adjunto

| Campo | Significado |
|---|---|
| `kind` | La clase del adjunto, como `caption` o `thumbnail`: hasta 40 caracteres, letras, dígitos, `_`, `.`, `:` y `-`, empezando por una letra o un dígito |
| `key` | Su nombre dentro del archivo y del tipo, único en ese ámbito: hasta 120 caracteres del mismo conjunto |
| `label` | Un nombre para las personas, como `Español (auto)`, hasta 255 caracteres, o `null` |
| `language` | Una etiqueta BCP 47, `mul` cuando mezcla varios idiomas, o `null` |
| `origin` | Quién lo produjo: `manual` para una persona, `generated` para un proceso automático. `manual` cuando no se indica |
| `content_state` | `known` cuando el servicio escribió o leyó su contenido; `unknown` para uno adoptado del proveedor y nunca leído, o que quedó incierto por una escritura que el proveedor falló a medias. Leerlo lo vuelve `known` |
| `sha256` | La huella de su contenido, calculada por el servicio cuando se escribe o se lee; `null` mientras `content_state` es `unknown` |
| `media_type` | El tipo de medio de su contenido, como `text/vtt` o `image/jpeg` |
| `size_bytes` | El tamaño de su contenido |
| `updated_at` | Cuándo se escribió por última vez |

El contenido se envía dentro de un cuerpo JSON, como texto (`encoding: utf-8`, el valor predeterminado) o como base64 (`encoding: base64`) para un contenido binario como una imagen. El texto no puede llevar un carácter NUL ni UTF-16 roto, y el base64 tiene que ser base64 (grupos de cuatro caracteres, relleno solo al final, saltos de línea admitidos) de al menos un byte: cualquier otra cosa responde `400` en lugar de guardar aquello en lo que se decodificaría. Una vez decodificado puede ocupar como máximo 5 MiB; uno mayor responde `422 attachment_too_large`.

## Subtítulos y otros tipos

El servicio no da a ningún tipo un significado especial, con una excepción: Bunny Stream solo guarda adjuntos del tipo `caption`, que muestra en su propio reproductor. Los subtítulos son el caso habitual:

| Uso | Tipo | Clave | Idioma | Origen | Tipo de medio |
|---|---|---|---|---|---|
| Una pista de subtítulos escrita por una persona | `caption` | `es` | `es` | `manual` | `text/vtt` |
| Una pista de subtítulos escrita por un servicio de subtitulado | `caption` | `es-auto` | `es` | `generated` | `text/vtt` |
| Una miniatura | `thumbnail` | `default` | `null` | `manual` o `generated` | `image/jpeg` |

Un archivo puede tener cualquier número de adjuntos. Las rutas son `GET /v1/files/{uuid}/attachments` para la lista, y `GET`, `PUT` y `DELETE /v1/files/{uuid}/attachments/{kind}/{key}` para uno; `POST /v1/files/{uuid}/attachments/batch` escribe hasta 64 de un mismo archivo a la vez.

## Dónde vive el contenido

| Módulo | Dónde |
|---|---|
| Almacenes de objetos (`local`, `s3`, `gcs`, `azure-blob`, `webdav`, `bunny-storage`) | La clave `files/<uuid>/attachments/<kind>/<key>` bajo el prefijo de la biblioteca, o `.file-manager/attachments/<fingerprint>/<kind>/<key>` para un archivo adoptado por una sincronización |
| `bunny-stream` | Un subtítulo del vídeo, con la clave como código de idioma y la etiqueta como nombre. Su contenido se vuelve a leer desde la red de distribución de `cdn_hostname`, que la lectura necesita |

Leer el contenido de un adjunto va al proveedor cada vez; la ficha se lee del servicio.

## Escrituras condicionales

Una escritura puede llevar una condición, para que nadie sobrescriba lo que no pretendía:

| Cabecera | Campo del cuerpo en un lote | La escritura sigue adelante solo si |
|---|---|---|
| `If-None-Match: *` | `if_none_match: "*"` | El adjunto todavía no existe |
| `If-Match: "<etag>"` | `if_match: "<sha256>"` | El adjunto existe y su huella es esta, es decir, nadie lo ha cambiado desde que se leyó |
| `If-Match: *` | | El adjunto existe |
| `If-None-Match: "<etag>"` | | La huella del adjunto no es esta |

Las cabeceras siguen RFC 9110: cada una puede enumerar varias etiquetas de entidad separadas por comas; `If-Match` compara de forma estricta, así que una etiqueta débil `W/` nunca coincide, e `If-None-Match` de forma débil. Una lectura con un `If-None-Match` que nombra el ETag del adjunto responde `304` sin cuerpo.

El *ETag* de un adjunto es su `sha256` entre comillas dobles. Llega en la cabecera `ETag` de cada lectura y cada escritura. Una condición que no se cumple responde `412 precondition_failed` y no se escribe nada; en un lote, ese elemento se informa como `precondition_failed` y los demás se escriben. Las condiciones se comprueban con la fila del archivo bloqueada, y el bloqueo se mantiene hasta que el contenido está en el proveedor y la ficha guardada: de dos escritores que piden `If-None-Match: *`, uno escribe y el otro recibe `412`. Si el proveedor falla a mitad de un lote, los adjuntos que acababa de crear se vuelven a eliminar, los que pudo sobrescribir pasan a `content_state: unknown` y ninguna otra ficha cambia.

Así es como un proceso automático escribe sus propios adjuntos sin sustituir nunca el trabajo de una persona:

1. lee la ficha del adjunto;
2. si no hay ninguna, escribe con `If-None-Match: *`;
3. si hay una con `origin: generated`, escribe con `If-Match` y su ETag;
4. si hay una con `origin: manual`, la deja.

Si una persona escribe el adjunto entre la lectura y la escritura, la condición falla y no se sobrescribe nada.

## Adjuntos escritos por orden

Un servicio del bus puede enviar la orden `store_attachment` en lugar de llamar a la API. Su campo `replace` indica qué hacer cuando el adjunto ya existe, y el servicio lo convierte en las condiciones anteriores, que se comprueban cuando se escribe el adjunto:

| `replace` | Sin adjunto | Uno con `origin: generated` | Uno con `origin: manual` |
|---|---|---|---|
| `always` | Se escribe | Se escribe | Se escribe |
| `generated_only` | Se escribe | Se escribe, solo si no ha cambiado desde que se comprobó | Se rechaza: `manual_exists` |
| `never` | Se escribe | Se rechaza: `exists` | Se rechaza: `exists` |

Diga lo que diga `replace`, una orden pedida (`fired_at`) antes de la escritura que guarda el adjunto, mediante otra orden o la API, se rechaza con `superseded`: las órdenes pueden llegar en cualquier orden, y gana la más reciente.

Si alguien cambia el adjunto entre la comprobación y la escritura, la comprobación se repite sobre lo que hay en ese momento, hasta tres veces. La orden se responde una sola vez con `attachment_stored`, que entonces lleva el `request` y el `requester` de la orden, o con `attachment_refused` y un `reason_code`. [Eventos y órdenes](page:guides/events-and-orders) muestra los mensajes.

## Eventos

| Evento | Se publica cuando | Lleva |
|---|---|---|
| `attachment_stored` | Se guarda o se sustituye un adjunto a través de la API y cambió su huella, su origen o su idioma; o siempre, cuando responde a `store_attachment` | El archivo (`uuid`, `library`) y el adjunto (`kind`, `key`, `language`, `origin`, `sha256`), más `request` y `requester` en el caso de una orden |
| `attachment_removed` | Se elimina un adjunto | El archivo y el adjunto (`kind`, `key`, `language`, `origin`) |

`file_available` también enumera los adjuntos del archivo cuando pasa a estar disponible. Ningún evento lleva el contenido de un adjunto.

## Adjuntos encontrados en el proveedor

Una sincronización de una biblioteca de Bunny Stream adopta los subtítulos que encuentra en cada vídeo: tipo `caption`, el código de idioma como clave, el código sin un `-auto` final como idioma, `origin: generated` cuando la clave termina en `-auto` y `manual` en los demás casos. Su huella se desconoce hasta que se vuelven a escribir, así que no llevan ETag. En los almacenes de objetos, una sincronización no adopta adjuntos.

## Borrado

`DELETE /v1/files/{uuid}/attachments/{kind}/{key}` borra el contenido en el proveedor y la ficha, y publica `attachment_removed`. Con `If-Match`, solo borra un adjunto cuya huella sea esa, y en caso contrario responde `412 precondition_failed`. Borrar un archivo borra con él todos sus adjuntos.
