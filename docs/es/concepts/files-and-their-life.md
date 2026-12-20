---
title: Los archivos y su ciclo de vida
summary: Qué contiene el registro de un archivo, las tres formas en que llega su contenido, cómo se entera el servicio de que ha llegado, sus estados, cómo se cambia, se sustituye y se borra, qué lo trae de vuelta y qué no, y qué dice cada evento.
order: 30
---

Un *archivo* es el registro que guarda el servicio de un contenido en un proveedor: un vídeo, un audio o un documento. Esta página trata todo lo que le ocurre a ese registro. El contenido en sí siempre está en el proveedor.

## Qué contiene un archivo

| Campo | Significado |
|---|---|
| `uuid` | El identificador del archivo, asignado por el servicio |
| `library` | La biblioteca, como su `provider` y su `external_id` |
| `folder` | Su carpeta dentro de la biblioteca, como `courses/2026`, o `null` |
| `name` | Su nombre para las personas, como máximo 1024 caracteres |
| `media_type` | El tipo de medio del contenido, como `video/mp4` |
| `size_bytes` | El tamaño, tal como se indicó al crearlo y después tal como lo comunica el proveedor; `null` mientras se desconoce |
| `status` | `pending_upload`, `processing`, `available`, `failed` o `expired`; véase [Estados](#estados) |
| `failure_reason` | Solo mientras está `failed`: `provider_processing_failed` o `upload_rejected` |
| `expires_at` | Solo mientras está `pending_upload`: hasta cuándo se espera el contenido |
| `metadata` | Hasta 64 pares de una clave y un valor de texto, 4 KiB en total. Las claves usan letras, dígitos, `_`, `.`, `:` y `-`, hasta 128 caracteres; los valores, hasta 1024 |
| `sha256` | La huella del contenido, cuando el proveedor la da (Bunny Storage); `null` en los demás casos |
| `media` | Solo en audio y vídeo, cuando el proveedor ha dicho algo de él: `duration_seconds` (Bunny Stream). Ausente en los demás casos |
| El bloque del proveedor | Lo que es propio del proveedor, bajo el nombre del proveedor: dónde está el archivo allí (`bunny_stream.video_id`, `s3.key`, `gcs.object`, `azure_blob.blob`, `path` en los demás) y lo que el módulo quiera mostrar además, como el estado y las resoluciones de Bunny. Un cliente puede ignorarlo |
| `created_at`, `updated_at` | Cuándo se creó y cuándo cambió por última vez |
| `renditions` | Solo con `include=renditions`, y solo para un archivo `available`: las versiones que ofrece el proveedor, tal como las indicó por última vez; se vuelven a preguntar pasados `RENDITIONS_CACHE_SECONDS` |
| `attachments` | Solo con `include=attachments`: las fichas de sus adjuntos |

Nunca se devuelve ningún identificador interno de la base de datos; todo identificador que es un uuid se llama `uuid`.

Un archivo no tiene idioma propio: en qué idioma está un vídeo o un documento es asunto de quien lo usa, y va en `metadata` si hay que guardarlo. `languages` se rechaza en un archivo nuevo y en un cambio. Un adjunto sí tiene `language`, que es como un proveedor distingue una pista de subtítulos de otra.

## Tres formas de que llegue el contenido

| Forma | Cuándo | El cliente |
|---|---|---|
| Subida directa | El módulo tiene `direct_upload`: S3, Google Cloud Storage, Azure, Bunny Stream | Envía el contenido al proveedor con el permiso de subida: un solo `PUT` a una dirección firmada, o una subida TUS a Bunny Stream |
| Subida a través del servicio | El módulo no tiene `direct_upload`: disco local, WebDAV, Bunny Storage | Envía el contenido en bruto a `PUT /v1/uploads/{token}` del servicio, que lo reenvía al proveedor a medida que llega |
| Copia desde una dirección | Se indica `source_url` y el módulo tiene `copy_from_url`: Bunny Stream | No envía nada: el proveedor descarga el contenido desde esa dirección HTTPS |

El permiso de subida indica cuál se aplica (`protocol` `put` o `tus`) y contiene la dirección, las cabeceras que hay que enviar y la caducidad, `UPLOAD_GRANT_SECONDS` después de la creación (una hora por defecto, desde un minuto hasta siete días). El token de una subida a través del servicio funciona una sola vez y solo se guarda como huella.

Una dirección desde la que copiar debe ser HTTPS, no llevar usuario ni contraseña, resolverse solo a direcciones públicas y, cuando `SOURCE_URL_ALLOWED_HOSTS` está fijada, tener uno de sus hosts. `ALLOW_PRIVATE_NETWORKS=true` levanta las comprobaciones de HTTPS y de direcciones privadas; está pensada para pruebas.

[Subir un archivo](page:guides/upload-a-file) indica los pasos de cada forma.

## Cómo se entera el servicio de que ha llegado el contenido

| Vía | Se usa para |
|---|---|
| El final de la subida a través del servicio | Disco local, WebDAV, Bunny Storage: la `api` lee el estado en el acto y la respuesta de la subida ya indica `available` |
| Un aviso firmado del proveedor | Bunny Stream, cuando la biblioteca tiene un `webhook_secret` y se ha indicado a Bunny que envíe avisos al servicio |
| La comprobación del `worker` | Todos los archivos: un trabajo `UPLOAD_VERIFICATION`, cada `UPLOAD_VERIFICATION_INTERVAL_MS` (5 segundos) durante los dos primeros minutos, después cada 15 segundos hasta el cuarto de hora, cada minuto hasta la hora y cada cinco minutos a partir de ahí, durante un máximo de `UPLOAD_VERIFICATION_MAX_HOURS` |
| `POST /v1/files/{uuid}/refresh` | Cualquier archivo, cuando se pide: una llamada al proveedor |

Sea cual sea la vía, el servicio lee el estado del proveedor y lo aplica. Cuando el contenido ha llegado y el proveedor todavía lo prepara (la codificación de Bunny Stream), el archivo pasa a `processing`. Cuando está completo, el archivo pasa a `available` y se publica `file_available`, con las variantes leídas antes de escribir nada: si el proveedor no puede indicarlas, nada cambia y la comprobación lo vuelve a intentar, de modo que nunca se anuncia un archivo sin ellas. Cuando el proveedor desiste del contenido, el archivo pasa a `failed` y se publica `file_failed`; si se le pide al proveedor que lo prepare de nuevo y lo consigue, como un vídeo codificado otra vez en Bunny Stream, la siguiente lectura de su estado (un aviso, una actualización o una sincronización) lo pasa a `available` y publica `file_available`. Cuando el proveedor indica que el tamaño o la duración han cambiado, se guardan; `file_updated` solo se publica para un archivo que ya estaba disponible. Cada cambio de estado solo se escribe si el archivo sigue donde se leyó, así que dos `worker` que leen el mismo proveedor por separado publican un solo hecho.

## Estados

```text
   POST …/files
        │
        ▼
 ┌────────────────┐ content arrived ┌────────────┐ ready ┌───────────┐
 │ pending_upload │ ───────────────►│ processing │──────►│ available │
 └────────────────┘                 └────────────┘       └───────────┘
   │        │  ready at once (object stores)  ▲              │
   │        └─────────────────────────────────┘              │
   │ expires_at passed        provider gave up               │
   ▼                          (from either waiting state)    │
 ┌─────────┐                  ┌────────┐                     │
 │ expired │                  │ failed │── prepared again ──►│
 └─────────┘                  └────────┘                     │
                    DELETE, or gone at the provider ─────────┘
                                   │
                                   ▼
                        record removed, marks left
```

| Estado | Significado | Permisos de lectura |
|---|---|---|
| `pending_upload` | El contenido no ha llegado; se espera hasta `expires_at`, `UPLOAD_VERIFICATION_MAX_HOURS` después de la creación según el reloj de la base de datos | Una orden lo espera; la API responde `409 file_not_available` |
| `processing` | El contenido ha llegado y el proveedor lo está preparando | Una orden lo espera; la API responde `409 file_not_available` |
| `available` | El contenido está en el proveedor y se puede leer | Permitidos |
| `failed` | El proveedor rechazó el contenido (`upload_rejected`) o desistió de prepararlo (`provider_processing_failed`). El servicio no lo vuelve a intentar por su cuenta; un archivo que el proveedor desistió de preparar pasa a `available` si el proveedor lo prepara más tarde, y uno cuyo contenido se rechazó no lo hace nunca | Rechazados |
| `expired` | El contenido no llegó a tiempo; se eliminó lo que el proveedor había reservado | Rechazados |

Un archivo `pending_upload` nunca se da por borrado porque el proveedor todavía no tenga su contenido: ese es el estado normal antes de la subida. Un archivo en cualquier otro estado que el proveedor ya no tiene se elimina cuando el servicio lo descubre, con `file_deleted`.

El registro de un archivo nuevo se escribe antes de que el proveedor reserve nada, con la comprobación de su subida ya en cola. Si el proveedor falla, se eliminan lo que reservó y el registro, y la llamada falla; un proceso que se detiene a medias deja un registro que la comprobación de su subida elimina. Una petición que envía el contenido a través del servicio reclama primero la subida: una segunda recibe `409 upload_in_progress`, y una que falla devuelve la subida para que el contenido se pueda enviar de nuevo, salvo que el proveedor lo rechazara definitivamente.

## Cambiar un archivo

`PATCH /v1/files/{uuid}` cambia `name`, `folder` y `metadata`. `metadata` se sustituye entero, no se combina. Mover un archivo a otra carpeta es cambiar su `folder`; `null` lo mueve a la raíz de la biblioteca. La carpeta se crea en el servicio cuando es nueva; en el proveedor no se mueve nada, porque la carpeta de un archivo solo vive en el servicio. Se publica `file_updated` solo con los campos que han cambiado de verdad, cada uno con su nuevo valor completo.

Los lotes cambian o borran hasta 10,000 archivos en una sola llamada; hasta 100 se hacen dentro de la llamada y, si son más, se convierten en una tarea. [Organizar archivos](page:guides/organise-files) los muestra.

## Sustituir el contenido

No hay ninguna ruta para sustituir el contenido de un archivo. Para guardar una versión nueva, cree un archivo nuevo y borre el antiguo cuando el nuevo esté `available`. Los adjuntos, en cambio, se sustituyen en el sitio; véase [Adjuntos](page:concepts/attachments).

## Borrar un archivo

`DELETE /v1/files/{uuid}` elimina el registro, sus adjuntos, sus subidas y sus permisos de lectura, y publica `file_deleted`, en una transacción con un trabajo `PROVIDER_OBJECT_DELETION`; después borra el contenido y todos los adjuntos en el proveedor (el vídeo entero en Bunny Stream) y cancela ese trabajo. Sus permisos de lectura dejan de funcionar en el acto. Si el proveedor falla, la llamada responde `204` igualmente y el trabajo elimina el contenido más tarde, reintentando hasta que el proveedor lo confirma; si nunca lo hace, el trabajo termina `FAILED` y lanza `notification_generated`. No queda nada en el proveedor esperando a una sincronización.

Crear un archivo sigue la misma regla: en cuanto el proveedor reserva el archivo se pone en cola un trabajo `PROVIDER_ORPHAN_CLEANUP`, que vence diez minutos después según el reloj de la base de datos, y la transacción que termina el archivo lo cancela. Si el proceso se detiene entre medias, el trabajo elimina lo que reservó el proveedor, así que no queda ningún vídeo ni objeto que no sea de ningún archivo.

El servicio deja *marcas de borrado*: una por la biblioteca y la referencia del archivo en el proveedor, y otra por su `uuid`. Mientras duran, se ignora un aviso tardío del proveedor, una sincronización no vuelve a adoptar el archivo y pedir el archivo responde `410 file_deleted` en lugar de `404`. Una marca dura `RETENTION_DELETED_RECORD_DAYS` (30 días por defecto) según el reloj de la base de datos: pasado su `expires_at` deja de contar y la retención la barre. Crear un archivo nuevo con la misma referencia del proveedor elimina la marca.

Un archivo también desaparece sin ninguna llamada cuando su proveedor ya no lo tiene: una actualización, un aviso o una sincronización que encuentra que falta un archivo lo elimina de la misma forma, sea cual sea su estado salvo `pending_upload`, cuyo contenido todavía no se espera. Una sincronización solo elimina un archivo que no listó cuando el proveedor confirma que no lo tiene; véase [Sincronizar una biblioteca](page:guides/synchronise-a-library).

## Qué dice cada evento

| Evento | Se publica cuando | Lleva |
|---|---|---|
| `file_imported` | Una sincronización encuentra un archivo que ya estaba en el proveedor | La ficha con su `status`, y las variantes y los adjuntos cuando está `available` |
| `file_created` | Se crea un archivo a través de la API | La ficha del archivo: `uuid`, `library`, `folder`, `name`, `media_type`, `size_bytes`, `metadata`, y `media` cuando el proveedor lo ha dicho |
| `file_available` | El contenido está en el proveedor y se puede leer | La ficha, hasta 16 variantes (`key`, `kind`, `has_audio`, `has_video`, `size_bytes`) y los adjuntos (`kind`, `key`, `language`, `origin`) |
| `file_failed` | El proveedor rechazó el contenido o desistió de prepararlo | La ficha y `failure` (`reason_code`, `message`) |
| `file_expired` | El contenido no llegó antes de `expires_at` | El `uuid` y la `library` del archivo y `expired_at` |
| `file_updated` | Un cambio a través de la API, o un tamaño o una duración nuevos comunicados por el proveedor para un archivo disponible | El `uuid` y la `library` del archivo y `changes`: solo lo que ha cambiado, con su nuevo valor |
| `file_deleted` | El archivo se borró, a través de la API, de un lote o porque el proveedor ya no lo tiene | El `uuid` y la `library` del archivo |

Ningún evento lleva el contenido, una credencial ni una dirección del proveedor. Para leer el contenido, un consumidor pide un permiso de lectura. Los eventos no tienen un orden pactado: compare `fired_at` y aplique solo lo que sea más reciente. [Eventos](page:reference/events) tiene un ejemplo de cada uno.
