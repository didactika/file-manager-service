---
title: API
summary: Todos los endpoints de la API HTTP v1, con su método, su ruta, su ámbito, lo que hacen, sus parámetros y sus respuestas, agrupados por tema.
order: 20
---

Esta página enumera todos los endpoints de la API. El [documento OpenAPI](asset:api/openapi.yaml) es el contrato, con todos los esquemas y un ejemplo de cada respuesta.

## Convenciones

| Tema | Regla |
|---|---|
| Dirección | Todas las rutas están bajo `PUBLIC_BASE_URL`, como `https://files.example.org` |
| Credencial | `Authorization: Bearer <service key or JWT>` en todas las rutas salvo las cinco marcadas como «ninguno» |
| Ámbito | Cada ruta necesita un ámbito; sin él, `403 insufficient_scope` |
| Bibliotecas | Una biblioteca se escribe en las rutas con su proveedor y su `external_id`, lo que la identifica en el proveedor: `/v1/libraries/s3/media-example`, `/v1/libraries/bunny-stream/100001`. El `external_id` no tiene espacios ni barras; cualquier otro carácter que una dirección no admite tal cual va codificado con porcentaje. Una biblioteca que la credencial no puede ver responde `404` |
| Bloques de proveedor | Lo que es de un proveedor va en un bloque con su nombre y con sus palabras (`s3`, `gcs`, `azure_blob`, `webdav`, `local`, `bunny_storage`, `bunny_stream`), en una biblioteca y en un archivo |
| Identificadores | Todo identificador que es un uuid se llama `uuid`; nunca se devuelve un identificador interno de la base de datos |
| Cuerpos | JSON (`application/json`), como máximo `BODY_LIMIT_BYTES` (`413 payload_too_large`); un cuerpo de otro tipo responde `415 unsupported_media_type`, salvo en las tres rutas que leen su cuerpo por sí mismas (`PUT /v1/uploads/{token}`, el formulario de `.../files/upload` y los avisos de un proveedor). Un campo que no figura en el contrato se rechaza con `400 invalid_request` |
| Texto | Un texto que la base de datos no puede guardar, un carácter NUL o UTF-16 roto (media pareja suplente), se rechaza con `400 invalid_request` esté donde esté: en la dirección, la consulta o el cuerpo |
| Direcciones que rechaza el enrutador | Una dirección mal formada (codificación porcentual incorrecta) responde `400 invalid_request` y un segmento más largo de lo que admite el enrutador `414 uri_too_long`, ambos como problemas; un `external_id` de 255 caracteres es alcanzable. Un `uuid` mal formado en una dirección responde `400` |
| Listas | HAL, como las escribe @didactika/prisma-autoread: `{ "data": [...], "pagination": {...}, "_links": {...} }`. `pagination` tiene `page`, `limit`, `total`, `totalPages`, `hasNext`, `hasPrev` y, por cursor, `nextCursor`; `_links` tiene `self`, `first`, `last`, `prev` y `next` por página, o `self` y `next` por cursor, absolutos y con los filtros. Toda lista admite `page` (desde 1) y `limit` (de 1 a 200, 50 por defecto), ambos en dígitos decimales (`0x10` o `1e1` responden `400`); los archivos de una biblioteca admiten además `cursor`, el `pagination.nextCursor` de la página anterior, pero no junto con `page`; un cursor que no escribió el servicio responde `400`. Un parámetro de lista puede repetirse hasta 200 veces. Un parámetro de consulta que una ruta no tiene responde `400 invalid_request` |
| Fechas | ISO 8601 en UTC con milisegundos |
| Errores | `application/problem+json` con un `code` estable; véase [Errores](page:reference/errors) |
| Límites | `RATE_LIMIT_PER_MINUTE` peticiones por minuto por identidad, una vez comprobada su credencial; las autenticaciones fallidas y las rutas sin credencial se cuentan por dirección, y una dirección que supera el límite de fallos se rechaza antes de comprobar su credencial. Por encima, `429 rate_limited` con `Retry-After`. Las rutas de salud no se cuentan |

## Endpoints

| Método y ruta | Ámbito | Qué hace |
|---|---|---|
| `GET /v1/providers` | `files:read` | Los módulos de proveedor del despliegue |
| `GET /v1/providers/{provider}` | `files:read` | Un módulo, con el esquema de su bloque |
| `GET /v1/libraries` | `files:read` | Las bibliotecas que ve la credencial, de todos los proveedores |
| `GET /v1/libraries/{provider}` | `files:read` | Las bibliotecas de un proveedor que ve la credencial |
| `POST /v1/libraries/{provider}` | `libraries:admin` | Registrar una biblioteca de ese proveedor |
| `GET /v1/libraries/{provider}/{external_id}` | `files:read` | Leer una biblioteca |
| `PATCH /v1/libraries/{provider}/{external_id}` | `libraries:admin` | Cambiar su nombre o los ajustes de su bloque |
| `DELETE /v1/libraries/{provider}/{external_id}` | `libraries:admin` | Eliminarla del servicio |
| `PUT /v1/libraries/{provider}/{external_id}/credentials` | `libraries:admin` | Fijar o rotar sus credenciales |
| `POST /v1/libraries/{provider}/{external_id}/sync` | `libraries:admin` | Pedir una sincronización |
| `GET /v1/providers/bunny-stream/video-libraries` | `libraries:admin` | Las bibliotecas de vídeo de la cuenta de Bunny |
| `POST /v1/providers/bunny-stream/video-libraries` | `libraries:admin` | Crear una biblioteca de vídeo en Bunny y registrarla |
| `POST /v1/providers/bunny-stream/video-libraries/{id}/registration` | `libraries:admin` | Registrar una biblioteca de vídeo de la cuenta de Bunny |
| `PUT /v1/providers/bunny-stream/video-libraries/{id}/webhook` | `libraries:admin` | Hacer que Bunny avise al servicio de una biblioteca de vídeo registrada |
| `POST /v1/providers/bunny-storage/storage-zones` | `libraries:admin` | Crear una zona de almacenamiento en Bunny y registrarla |
| `POST /v1/libraries/{provider}/{external_id}/files` | `files:write` | Crear un archivo y obtener su permiso de subida, o copiarlo desde una dirección |
| `POST /v1/libraries/{provider}/{external_id}/files/upload` | `files:write` | Crear un archivo y enviar su contenido en un formulario |
| `GET /v1/libraries/{provider}/{external_id}/files` | `files:read` | Listar sus archivos |
| `GET /v1/files/{uuid}` | `files:read` | Leer un archivo |
| `PATCH /v1/files/{uuid}` | `files:write` | Cambiar un archivo |
| `DELETE /v1/files/{uuid}` | `files:delete` | Borrar un archivo |
| `POST /v1/files/{uuid}/refresh` | `files:write` | Volver a leer su estado en el proveedor |
| `POST /v1/files/batch/get` | `files:read` | Leer varios archivos |
| `POST /v1/files/batch/update` | `files:write` | Cambiar varios archivos |
| `POST /v1/files/batch/delete` | `files:delete` | Borrar varios archivos |
| `PUT /v1/uploads/{token}` | Ninguno: el token | Enviar el contenido de un archivo a través del servicio |
| `GET /v1/libraries/{provider}/{external_id}/folders` | `files:read` | Listar sus carpetas |
| `POST /v1/libraries/{provider}/{external_id}/folders` | `files:write` | Crear una carpeta |
| `DELETE /v1/libraries/{provider}/{external_id}/folders?path=…` | `files:delete` | Borrar una carpeta vacía |
| `GET /v1/files/{uuid}/attachments` | `files:read` | Listar los adjuntos de un archivo |
| `GET /v1/files/{uuid}/attachments/{kind}/{key}` | `files:read` | Leer un adjunto, su ficha o su contenido |
| `PUT /v1/files/{uuid}/attachments/{kind}/{key}` | `attachments:write` | Guardar un adjunto, con una condición si se desea |
| `DELETE /v1/files/{uuid}/attachments/{kind}/{key}` | `attachments:write` | Eliminar un adjunto |
| `POST /v1/files/{uuid}/attachments/batch` | `attachments:write` | Guardar varios adjuntos de un archivo |
| `POST /v1/files/{uuid}/grants` | `grants:create` | Crear un permiso de lectura |
| `GET /v1/grants/{uuid}` | `grants:create` | Leer un permiso de lectura y su estado |
| `DELETE /v1/grants/{uuid}` | `grants:create` | Revocar un permiso de lectura |
| `GET /v1/content/{token}` | Ninguno: el token | Leer el contenido al que da acceso un permiso, o un rango de él |
| `HEAD /v1/content/{token}` | Ninguno: el token | Saber qué da un permiso, sin usarlo |
| `POST /v1/providers/{provider}/webhooks/{external_id}` | Ninguno: la firma | Recibir un aviso de un proveedor |
| `GET /v1/tasks/{uuid}` | `files:read` | Leer una tarea larga |
| `GET /v1/openapi.json`, `GET /v1/openapi.yaml` | `files:read` | El contrato de esta API HTTP (OpenAPI 3.1) |
| `GET /v1/asyncapi.json`, `GET /v1/asyncapi.yaml` | `files:read` | El contrato de los mensajes del servicio (AsyncAPI 3.0) |
| `GET /v1/operations/queue` | `operations:read` | La cola de trabajos por tipo |
| `GET /v1/operations/metrics` | `operations:read` | Las métricas de la última hora |
| `GET /health/live` | Ninguno | El proceso está en marcha |
| `GET /health/ready` | Ninguno | El proceso puede atender peticiones |

## Proveedores

### `GET /v1/providers`

Una página HAL de los módulos activados en `PROVIDERS`, por orden de nombre. Admite `page` y `limit`.

| Campo | Significado |
|---|---|
| `provider`, `title` | El nombre del módulo y un nombre para las personas |
| `block` | El nombre de su bloque en una biblioteca y en un archivo, como `bunny_stream` |
| `capabilities` | Lo que puede hacer |
| `library.identifier` | El campo del bloque que dice dónde está una biblioteca en el proveedor, como `bucket` o `library_id` |
| `library.schema` | El JSON Schema del bloque de una biblioteca: el identificador y los ajustes, con sus valores predeterminados |
| `file.identifier` | El campo del bloque de un archivo que dice dónde está, como `key` o `video_id` |
| `credentials` | `[{ "name", "required" }]`: las credenciales que pide una biblioteca |

Véase [Proveedores](page:reference/providers).

### `GET /v1/providers/{provider}`

`200` con un módulo, como en la lista. `404` cuando es desconocido o no está activado.

## Bibliotecas

### `GET /v1/libraries`

Una página de las bibliotecas que ve la credencial, de todos los proveedores, ordenadas por `provider` y, dentro de cada uno, por `external_id`. Admite `page` y `limit`.

### `GET /v1/libraries/{provider}`

La misma página con las bibliotecas de un solo proveedor. `404` cuando el proveedor no está activado y no tiene ninguna biblioteca.

### `POST /v1/libraries/{provider}`

`{provider}` es un módulo activado. El cuerpo:

| Campo | Obligatorio | Significado |
|---|---|---|
| `name` | Sí | Un nombre para las personas, como máximo 255 caracteres |
| El bloque del proveedor, como `s3` | Sí | Dónde está la biblioteca en el proveedor, con el nombre que le da el módulo (`bucket`, `container`, `library_id`…; sin espacios ni barras, ni `.` ni `..`, como máximo 255 caracteres), que pasa a ser su `external_id`, y los ajustes del módulo, que se comprueban con su esquema |

`201` con la biblioteca. `400 invalid_request` para cualquier otro campo, entre ellos `provider` y el bloque de otro proveedor; `409 library_exists` si ese lugar del proveedor ya está registrado; `422 provider_not_available` si el módulo está desactivado; `404` si la credencial no puede ver esa biblioteca. Una biblioteca local se comprueba en el acto. Publica `library_registered`.

### La biblioteca

| Campo | Significado |
|---|---|
| `provider`, `external_id` | El módulo y lo que identifica la biblioteca en el proveedor: las dos piezas de su dirección. No cambian nunca |
| `name` | Tal como se registró o se cambió |
| El bloque del proveedor | Dónde está la biblioteca en el proveedor y sus ajustes, completados con los valores predeterminados del módulo |
| `capabilities` | Lo que puede hacer su módulo |
| `credentials.fields` | Una entrada por cada credencial fijada: `name`, `source` (`value` o `reference`), `set_at`, y `last4` para un valor de al menos 12 caracteres |
| `created_at`, `updated_at` | Cuándo se registró y cuándo cambió por última vez |

### `GET /v1/libraries/{provider}/{external_id}`

`200` con la biblioteca, o `404`.

### `PATCH /v1/libraries/{provider}/{external_id}`

`name`, el bloque del proveedor o ambos; el bloque sustituye los ajustes enteros y se comprueba. `200` con la biblioteca. `400` para un cuerpo vacío o cualquier otro campo, entre ellos `provider` y `external_id`; `422 library_place_fixed` cuando el bloque nombra otro lugar del proveedor. Un nombre nuevo publica `library_updated`.

### `DELETE /v1/libraries/{provider}/{external_id}`

`204`. Elimina del servicio la biblioteca, sus credenciales y los registros de sus archivos, carpetas, adjuntos, subidas y permisos; el contenido en el proveedor se queda. Publica `library_removed`.

### `PUT /v1/libraries/{provider}/{external_id}/credentials`

Cuerpo `{ "credentials": { "<name>": "<value or secret:<name>>" } }`. Los nombres deben ser los del módulo; los obligatorios que nunca se fijaron deben estar presentes. Antes de guardarlas, se abre con ellas la biblioteca en el proveedor. `200` con `{ "fields": [...] }` como en la biblioteca. Errores: `400` por nombres desconocidos o ausentes, `422 secret_store_not_configured`, `secret_not_found`, `library_not_found_at_provider`, `credentials_invalid`, `502 provider_error`.

### `POST /v1/libraries/{provider}/{external_id}/sync`

`202` con una tarea de tipo `library_sync`, o con la sincronización que ya está en `queued` o `running`. `501` sin `listing`. Véase [Sincronizar una biblioteca](page:guides/synchronise-a-library).

## Cuenta de Bunny

Estas rutas necesitan `BUNNY_ACCOUNT_KEY`; sin ella responden `422 bunny_account_not_configured`. La clave de la cuenta solo crea y encuentra; cada biblioteca registrada aquí trabaja con su propia clave, como una registrada con `POST /v1/libraries/{provider}`.

### `GET /v1/providers/bunny-stream/video-libraries`

`200` con una página HAL (`page`, `limit`) cuyo `data` es `[{ "id", "name", "library" }]`: las bibliotecas de vídeo de la cuenta y, en `library`, la biblioteca de este servicio que la contiene, como `{ "provider", "external_id" }`, o `null`.

### `POST /v1/providers/bunny-stream/video-libraries`

Cuerpo `{ "name", "bunny_stream"?, "webhook"? }`. Crea la biblioteca de vídeo en Bunny y la registra con su clave de API, como `/v1/libraries/bunny-stream/<su id en Bunny>`; `cdn_hostname` sale de su zona de distribución salvo que `bunny_stream` traiga uno. `201` con la biblioteca. Publica `library_registered`. Errores: `422 bunny_name_rejected` cuando Bunny rechaza el nombre.

### `POST /v1/providers/bunny-stream/video-libraries/{id}/registration`

Cuerpo `{ "bunny_stream"?, "webhook"? }`, o ninguno. Registra una biblioteca de vídeo que ya existe en la cuenta, con su nombre y su clave de API, y, salvo que `webhook` sea `false`, configura su webhook en Bunny con la dirección de este servicio. `201` con la biblioteca. Errores: `404` cuando la cuenta no tiene esa biblioteca, `409 library_exists` cuando ya está registrada.

### `PUT /v1/providers/bunny-stream/video-libraries/{id}/webhook`

Sin cuerpo. Para una biblioteca de vídeo registrada sin su webhook: guarda la clave de solo lectura de la biblioteca, con la que Bunny firma sus avisos, y configura su webhook en Bunny con `/v1/providers/bunny-stream/webhooks/{id}` de este servicio. `200` con `{ "webhook_url", "library" }`. Errores: `404` cuando la biblioteca no está registrada o la cuenta no la tiene, `422 bunny_webhook_unavailable` cuando Bunny no da una clave con la que comprobar los avisos.

### `POST /v1/providers/bunny-storage/storage-zones`

Cuerpo `{ "name", "region"?, "bunny_storage"? }`, `region` `DE` por defecto. Crea la zona de almacenamiento en Bunny y la registra con su contraseña y su dirección de almacenamiento, como `/v1/libraries/bunny-storage/<name>`. `201` con la biblioteca. Errores: `422 bunny_name_rejected` cuando el nombre está ocupado.

## Archivos

### `POST /v1/libraries/{provider}/{external_id}/files`

| Campo | Obligatorio | Significado |
|---|---|---|
| `name` | Sí | De 1 a 1024 caracteres |
| `media_type` | Sí | Un tipo de medio, como `video/mp4` |
| `size_bytes` | No | Un número entero, al menos 0 |
| `folder` | No | Una ruta de carpeta relativa, o `null` |
| `metadata` | No | Como máximo 64 pares y 4 KiB; `{}` por defecto |
| `source_url` | No | Una dirección desde la que el proveedor copia el contenido |

Cualquier otro campo, entre ellos `languages`, responde `400 invalid_request`. `201` con `{ "file": …, "upload": … }`. `upload` es el permiso de subida (`protocol`, `url`, `headers`, `expires_at`), o `null` con `source_url`. Errores: `422 upload_too_large`, `422 source_url_*` y `source_host_not_allowed`, `501 not_supported` para `source_url` sin `copy_from_url`, `502 provider_error`. Publica `file_created`. Véase [Subir un archivo](page:guides/upload-a-file).

### `POST /v1/libraries/{provider}/{external_id}/files/upload`

`multipart/form-data` con `name`, `media_type`, `folder` y `metadata` (un objeto JSON), todos opcionales y en cualquier orden alrededor de `file`, el contenido; solo `media_type` tiene que ir antes. `name` y `media_type` toman por defecto los del archivo enviado. `201` con `{ "file": … }` cuando el contenido ya está en el proveedor (`available`, o `processing` mientras el proveedor lo prepara). Errores: `400 invalid_request` (no es un formulario, falta `file`, un campo después de él, un campo incorrecto), `413 payload_too_large` (por encima de `PROXY_UPLOAD_MAX_BYTES`), `502 provider_error`; el archivo se borra cuando la subida falla. Publica `file_created`, y `file_available` cuando el contenido se puede leer. Véase [Subir un archivo](page:guides/upload-a-file).

### El archivo

| Campo | Significado |
|---|---|
| `uuid`, `library` | El archivo y su biblioteca (`provider`, `external_id`) |
| `folder`, `name`, `media_type` | Dónde está, su nombre, su tipo de medio |
| `size_bytes` | Cuando se conoce |
| `metadata` | Tal como se fijaron |
| `status` | `pending_upload`, `processing`, `available`, `failed` o `expired`; `failure_reason` mientras está `failed`, `expires_at` mientras está `pending_upload` |
| `sha256` | Cuando el proveedor lo da |
| `media` | Solo en audio o vídeo, cuando el proveedor ya lo ha dicho: `duration_seconds` |
| El bloque del proveedor, como `bunny_stream` | Dónde está el archivo en el proveedor, con el nombre que le da el módulo (`key`, `object`, `blob`, `path`, `video_id`), y lo que muestra el módulo, como `status`, `available_resolutions` y `mp4_fallback` de Bunny |
| `created_at`, `updated_at` | |
| `renditions` | Solo con `include=renditions`: `key`, `kind` (`original`, `video`, `audio`), `media_type`, `has_audio`, `has_video`, `size_bytes` |
| `attachments` | Solo con `include=attachments`: las fichas de sus adjuntos |

### `GET /v1/libraries/{provider}/{external_id}/files`

| Parámetro | Significado |
|---|---|
| `folder` | Solo los archivos que están directamente en esta carpeta; una ruta como se escribe una carpeta (sin partes vacías, `.` ni `..`), o `400` |
| `status` | `pending_upload`, `processing`, `available`, `failed` o `expired` |
| `media_type` | Un tipo de medio, o `type/*` para todos los subtipos; cualquier otra cosa, como `*/*`, responde `400` |
| `uuid` | Uno de estos uuid: el parámetro repetido o una lista separada por comas, hasta 200 |
| `q` | El nombre contiene este texto literalmente (`%` y `_` no son comodines), sin distinguir mayúsculas de minúsculas (lo sirve un índice de trigramas), o el uuid o el id en el proveedor es este texto. Donde no se pudo crear el índice de trigramas, el nombre empieza por este texto |
| `updated_since` | Cambiado en esta hora ISO 8601 con zona horaria, o después |
| `include` | `renditions`, `attachments`, separados por comas |
| `page`, `limit`, `cursor` | Paginación, por cursor salvo que se dé `page`; no `page` junto con `cursor` |

`200` con una página HAL, primero los más recientes, leída por cursor por defecto, de modo que una lista larga cuesta lo mismo al final que al principio. Los filtros se combinan. Las variantes salen de lo que guarda cada archivo, y solo se vuelven a preguntar al proveedor pasados `RENDITIONS_CACHE_SECONDS`.

### `GET /v1/files/{uuid}`

Admite `include`. `200` con el archivo. Con `renditions`, se pregunta al proveedor cuando lo que guarda el archivo tiene más de `RENDITIONS_CACHE_SECONDS`. `410 file_deleted` mientras dura la marca de un archivo borrado.

### `PATCH /v1/files/{uuid}`

Al menos uno de `name`, `folder` (o `null`), `metadata` (se sustituye entero); cualquier otro campo responde `400`. `200` con el archivo. Publica `file_updated` solo con lo que cambió.

### `DELETE /v1/files/{uuid}`

`204`. Borra el contenido y los adjuntos en el proveedor, el registro, sus adjuntos, sus subidas y sus permisos; deja marcas de borrado, durante las que el archivo responde `410 file_deleted`. Publica `file_deleted`, una sola vez: de dos borrados del mismo archivo que compiten, uno responde `204` y el otro `410`.

### `POST /v1/files/{uuid}/refresh`

Una llamada al proveedor. `200` con el archivo al día; `404` cuando un archivo disponible ha desaparecido del proveedor, lo que lo elimina. Publica `file_available`, `file_updated` o `file_deleted` solo si hay un cambio.

### `POST /v1/files/batch/get`

Cuerpo `{ "uuids": [...], "include": ["renditions", "attachments"] }`, de 1 a 500 uuids. `200` con `items` y `not_found`.

### `POST /v1/files/batch/update`

Cuerpo `{ "items": [{ "uuid": "…", "changes": { "name", "folder", "metadata" } }] }`, de 1 a 10,000 elementos. Hasta 100: `200` con `results`, un `{ "uuid", "status" }` por elemento (`updated`, `not_found`). Más: `202` con una tarea de tipo `batch_update`.

### `POST /v1/files/batch/delete`

Cuerpo `{ "uuids": [...] }`, de 1 a 10,000. Hasta 100: `200` con `results` (`deleted`, `not_found`, o `rejected` con un `code`); un archivo que otra llamada borró antes, como un lote que se solapa, es `not_found`, de modo que cada archivo se borra y se publica una sola vez. Más: `202` con una tarea de tipo `batch_delete`.

### `PUT /v1/uploads/{token}`

Sin credencial: el token del permiso de subida, que se usa una vez. El cuerpo es el contenido, en bruto, con su tipo de medio. `200` con `{ "uuid", "status": "available" }`. Errores: `404` (token desconocido, usado o caducado), `409 file_already_available`, `410 file_deleted` (el archivo se borró mientras llegaba su contenido, que se vuelve a quitar del proveedor), `413 payload_too_large` (por encima de `PROXY_UPLOAD_MAX_BYTES`), `422 upload_body_not_raw` (enviado como JSON), `502 provider_error`.

## Carpetas

### `GET /v1/libraries/{provider}/{external_id}/folders`

Todas las carpetas de la biblioteca, ordenadas por ruta, con `files`, el número de archivos que están directamente en cada una, por páginas HAL (`page`, `limit`). `parent` deja solo las carpetas que están directamente dentro de esa ruta.

### `POST /v1/libraries/{provider}/{external_id}/folders`

Cuerpo `{ "path": "courses/2027" }`. `201` con `{ "path", "files" }`. Una carpeta que ya existe no es un error.

### `DELETE /v1/libraries/{provider}/{external_id}/folders?path=…`

`204`, con sus subcarpetas. `409 folder_not_empty` cuando hay un archivo en ella o por debajo; `404` cuando no existe esa carpeta.

## Adjuntos

### `GET /v1/files/{uuid}/attachments`

Los adjuntos del archivo, ordenados por tipo y por clave, por páginas HAL (`page`, `limit`). `kind` deja solo los adjuntos de ese tipo.

### El adjunto

`kind`, `key`, `label`, `language`, `origin` (`manual`, `generated`), `sha256`, `media_type`, `size_bytes`, `updated_at`.

### `GET /v1/files/{uuid}/attachments/{kind}/{key}`

Sin `Accept`, o con uno que incluya `application/json`: `200` con la ficha. Con cualquier otro `Accept`: `200` con el contenido, en su tipo de medio, leído del proveedor. En ambos casos con `ETag`, el `sha256` entre comillas, cuando se conoce; con un `If-None-Match` que lo nombra, `304` sin cuerpo. `404` cuando no existe; `400` para un tipo o una clave no válidos, igual que en `PUT` y `DELETE`.

### `PUT /v1/files/{uuid}/attachments/{kind}/{key}`

Cabeceras `If-None-Match` e `If-Match`, opcionales, evaluadas como dice RFC 9110: `*`, o etiquetas de entidad separadas por comas (`If-Match` compara de forma estricta, así que una etiqueta débil `W/` nunca coincide; `If-None-Match` de forma débil). Cuerpo: `media_type` y `content` obligatorios; `label`, `language`, `origin` (`manual` por defecto), `encoding` (`utf-8` o `base64`). Un contenido `base64` que no es base64, o un texto con un carácter NUL, responde `400`. `201` cuando se crea, `200` cuando se sustituye, con la ficha y `ETag`. Errores: `412 precondition_failed`, `422 attachment_too_large` (más de 5 MiB decodificado), `422 attachment_kind_not_supported` (Bunny Stream, distinto de `caption`), `502 provider_error`. Publica `attachment_stored` cuando cambió el contenido, el origen o el idioma.

### `DELETE /v1/files/{uuid}/attachments/{kind}/{key}`

Cabecera `If-Match: "<sha256>"`, opcional. `204`; `412 precondition_failed` cuando la huella es distinta; `404` cuando no existe. Publica `attachment_removed`.

### `POST /v1/files/{uuid}/attachments/batch`

Cuerpo `{ "items": [...] }`, de 1 a 64 elementos, cada uno el cuerpo de un `PUT` más `kind`, `key` y, opcionalmente, `if_match` (la huella, entre comillas o no) e `if_none_match: "*"`. `200` con `results`: `{ "kind", "key", "status": "stored", "sha256" }` o `{ …, "status": "precondition_failed" }`. El mismo tipo y la misma clave dos veces responden `400`; un elemento demasiado grande o de un tipo que el proveedor no guarda hace fallar la llamada entera.

## Permisos

### `POST /v1/files/{uuid}/grants`

| Campo | Valor predeterminado | Significado |
|---|---|---|
| `rendition` | `original` | Una variante que tenga el archivo |
| `expires_in_seconds` | `READ_GRANT_MAX_SECONDS` | Al menos 60; se recorta a `READ_GRANT_MAX_SECONDS` |
| `max_uses` | `null` | De 1 a 1,000,000, o `null` para no poner límite |

`201` con `uuid`, `file_uuid`, `rendition`, `status`, `url` (que solo se muestra aquí), `expires_at` (según el reloj de la base de datos), `max_uses`, `uses`, `revoked_at`, `created_at`. Errores: `409 file_not_available`, `404` para una variante que el archivo no tiene, `422 no_audio` cuando se pide `audio` y ninguna variante tiene audio. Una variante se nombra por su clave, como `play_720p`, o con la palabra clave `audio`, la variante más ligera con audio que se pueda leer en ese momento; la respuesta da la clave de la variante que se lee.

### `GET /v1/grants/{uuid}`

`200` con el permiso y su `status` (`active`, `revoked`, `expired`, `exhausted`), calculado por la base de datos; nunca su dirección. `404 grant_not_found` cuando el permiso no existe o su archivo no es visible.

### `DELETE /v1/grants/{uuid}`

`204`; la dirección deja de funcionar en el acto, y una transmisión bajo él se corta en su siguiente comprobación. Revocar de nuevo conserva la primera revocación. `404 grant_not_found` cuando el permiso no existe o su archivo no es visible.

### `GET /v1/content/{token}`

Sin credencial: el token. Con `HEAD`, las mismas comprobaciones y errores, pero no cuenta ningún uso, no pide ninguna dirección al proveedor ni lee contenido: `200` con `Content-Type`, `Content-Length` para el original y `Accept-Ranges: bytes` cuando el servicio transmite. Con `GET`, prepara la respuesta y después cuenta un uso: `302` con `Location`, una dirección del proveedor firmada para `READ_URL_SECONDS` y nunca más allá de la caducidad del permiso, o `200` con el contenido transmitido cuando la biblioteca no puede firmar, cortado cuando el cliente se va y cuando el permiso caduca o se revoca. Una transmisión sirve un rango de bytes de `Range` (`206` con `Content-Range`, un uso) y responde `416 range_not_satisfiable` con `Content-Range: bytes */<tamaño>`, y sin uso, a un rango fuera del contenido; varios rangos u otra unidad se ignoran y se envía el contenido entero. Errores: `404 grant_not_found`, `410 grant_gone` con `reason` (`expired`, `revoked`, `exhausted`, `file_unavailable`), `422 library_setting_missing`, `502 provider_error`, `503 provider_unavailable` con `Retry-After`; un fallo del proveedor no gasta ningún uso.

## Avisos de los proveedores

### `POST /v1/providers/{provider}/webhooks/{external_id}`

Sin credencial: la firma. `{provider}` y `{external_id}` nombran la biblioteca, como en `/v1/libraries/{provider}/{external_id}`. El cuerpo es lo que envíe el proveedor, comprobado byte a byte. `202` con `{ "accepted": true }` y un trabajo en cola; `401 invalid_signature`; `404` cuando el módulo no tiene esa biblioteca; `501` para un módulo sin `webhooks`. Véase [Recibir avisos de los proveedores](page:guides/receive-provider-notices).

## Tareas

### `GET /v1/tasks/{uuid}`

`200` con `uuid`, `kind` (`library_sync`, `batch_update`, `batch_delete`), `status` (`queued`, `running`, `completed`, `failed`), `progress` (`total`, `done`, `failed`), `result`, `created_at`, `finished_at`. La ve la identidad que la inició o una que ve todas las bibliotecas; `404` en otro caso.

## Contratos

El servicio sirve sus propios contratos, para que un cliente, una pasarela o un portal de documentación los lea del despliegue al que va a llamar. Son los ficheros que se guardan en `docs/api` del repositorio, en JSON o en YAML.

### `GET /v1/openapi.json` y `GET /v1/openapi.yaml`

`200` con el documento OpenAPI 3.1 de esta API. Su `servers` es la dirección de este despliegue (`PUBLIC_BASE_URL`), de modo que una herramienta que lo cargue llama al servicio del que lo leyó.

### `GET /v1/asyncapi.json` y `GET /v1/asyncapi.yaml`

`200` con el documento AsyncAPI 3.0: las órdenes que el servicio atiende y los eventos que publica.

Las cuatro rutas piden el permiso `files:read`: quien puede leer del servicio puede leer sus contratos. Responden `404` cuando el despliegue no lleva los documentos (`CONTRACTS_DIR`).

## Operación

### `GET /v1/operations/queue`

`200` con `types`: para cada tipo de trabajo presente, `pending`, `processing`, `retrying`, `failed` y `oldest_pending_seconds`. Véase [Operación](page:guides/operations).

### `GET /v1/operations/metrics`

`200` con `messaging`, `queue`, `provider_calls` y `grants` de la última hora. Con `Accept: text/plain`, el formato de texto de Prometheus. Véase [Operación](page:guides/operations) para los nombres.

## Estado de salud

### `GET /health/live`

`200 { "status": "ok" }`.

### `GET /health/ready`

`200 { "status": "ok", "checks": { "database": "ok" } }`, o `503 { "status": "unavailable", "checks": { "database": "unavailable" } }`.
