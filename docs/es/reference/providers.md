---
title: Proveedores
summary: Una entrada por módulo de proveedor, con sus capacidades, su bloque y lo que identifica en él una biblioteca y un archivo, sus ajustes con sus valores predeterminados, sus credenciales, cómo viajan las subidas y las lecturas, sus límites y las variables que le afectan.
order: 50
---

Aquí figura cada módulo de proveedor del servicio con todo lo que necesita una biblioteca suya. [Bibliotecas y proveedores](page:concepts/libraries-and-providers) explica el modelo; [Registrar una biblioteca](page:guides/register-a-library), las llamadas. Un módulo solo está disponible cuando su nombre está en `PROVIDERS`.

Todos los módulos están sujetos a `PROVIDER_MAX_CONCURRENCY`, `PROVIDER_MAX_ATTEMPTS` y, en las llamadas HTTP de los módulos WebDAV y Bunny, `PROVIDER_TIMEOUT_MS`. Lo que es de un proveedor viaja en un bloque con su nombre y escrito con sus palabras, en una biblioteca y en un archivo: dónde está la biblioteca, sus ajustes y dónde está el archivo. Los ajustes se comprueban de forma estricta: un ajuste desconocido se rechaza. `GET /v1/providers/{provider}` da lo mismo en JSON, con el JSON Schema del bloque. En los almacenes de objetos, cada clave se escribe bajo `prefix`, cuando está fijado, con la disposición `files/<uuid>/content` y `files/<uuid>/attachments/<kind>/<key>`.

## Resumen

| Módulo | Título | Biblioteca | Subida | Lectura | Variantes | Adjuntos | Avisos | Copia desde una dirección |
|---|---|---|---|---|---|---|---|---|
| `local` | Disco local | Directorio | A través del servicio | A través del servicio | Original | Sí | No | No |
| `s3` | S3 y almacenes de objetos compatibles | Bucket | `PUT` firmado | `GET` firmado | Original | Sí | No | No |
| `gcs` | Google Cloud Storage | Bucket | `PUT` firmado (V4) | `GET` firmado (V4) | Original | Sí | No | No |
| `azure-blob` | Azure Blob Storage | Contenedor | `PUT` con SAS | `GET` con SAS | Original | Sí | No | No |
| `webdav` | WebDAV | Carpeta | A través del servicio | A través del servicio | Original | Sí | No | No |
| `bunny-storage` | Bunny Storage | Zona de almacenamiento | A través del servicio | Pull zone firmada, o a través del servicio | Original | Sí | No | No |
| `bunny-stream` | Bunny Stream | Biblioteca de vídeos | TUS | Red de distribución | Original y copias MP4 | Solo subtítulos | Sí | Sí |

## `local`

El disco del servicio, un directorio por biblioteca bajo `LOCAL_STORAGE_ROOT`.

| Elemento | Detalle |
|---|---|
| Capacidades | `attachments`, `batch_delete`, `listing` |
| Bloque | `local`, en una biblioteca y en un archivo |
| `directory` | Dónde está la biblioteca: un nombre de directorio sencillo, una letra o un dígito, y después letras, dígitos, `.`, `_` y `-`, sin `..` |
| Archivo | `path`: la ruta del contenido dentro del directorio |
| Ajustes | `prefix` (texto, como máximo 255 caracteres, opcional) |
| Credenciales | Ninguna |
| Comprobación | El directorio se crea cuando se registra la biblioteca |
| Subidas | A través del servicio; se escriben en un archivo temporal que se renombra al completarse |
| Lecturas | Se transmiten a través del servicio, con un tipo de medio deducido de la clave: `application/octet-stream` para el contenido de un archivo |
| Listado | Recorre el directorio; los archivos temporales se omiten |
| Borrado | Se declara `batch_delete`; los archivos se borran uno tras otro |
| Variables | `LOCAL_STORAGE_ROOT` (`./data`; `/data` en el archivo de Compose y en la base de Kubernetes) |
| Límites | La API y el `worker` deben compartir el directorio. Una clave nunca puede salir del directorio de la biblioteca |

## `s3`

Amazon S3 y cualquier almacén que hable su API, como MinIO, Cloudflare R2, Wasabi, Backblaze B2, DigitalOcean Spaces o SeaweedFS.

| Elemento | Detalle |
|---|---|
| Capacidades | `direct_upload`, `signed_urls`, `attachments`, `batch_delete`, `listing` |
| Bloque | `s3`, en una biblioteca y en un archivo |
| `bucket` | Dónde está la biblioteca: el bucket |
| Archivo | `key`: la clave del objeto |
| Ajustes | `region` (texto, como máximo 64; `us-east-1`), `endpoint` (una dirección `http` o `https` de un almacén distinto de Amazon; opcional), `force_path_style` (`true` escribe el bucket en la ruta, como necesitan muchos almacenes compatibles; `false`), `prefix` (opcional) |
| Credenciales | `access_key_id`, `secret_access_key`; `session_token`, opcional |
| Comprobación | Un `HEAD` del bucket |
| Subidas | Un `PUT` firmado con la cabecera `content-type`, válido durante la vida del permiso de subida, al menos 60 segundos |
| Lecturas | Un `GET` firmado, válido durante `READ_URL_SECONDS`, al menos 30 segundos; solo la variante `original` |
| Listado | Páginas de hasta 1000 claves |
| Límites | Una subida lleva como máximo 5 GiB; un `size_bytes` mayor responde `422 upload_too_large`. Los borrados se hacen con 1000 claves por llamada |

## `gcs`

Google Cloud Storage, con su propia API.

| Elemento | Detalle |
|---|---|
| Capacidades | `direct_upload`, `signed_urls`, `attachments`, `batch_delete`, `listing` |
| Bloque | `gcs`, en una biblioteca y en un archivo |
| `bucket` | Dónde está la biblioteca: el bucket |
| Archivo | `object`: el nombre del objeto |
| Ajustes | `project_id` (texto, como máximo 128; opcional, por defecto el proyecto de la clave), `api_endpoint` (la dirección de otro endpoint; opcional), `emulator` (`true` solo para un emulador local: no se pide un token de acceso a Google; `false`), `prefix` (opcional) |
| Credenciales | `service_account_json`: la clave JSON entera de una cuenta de servicio, con `client_email` y `private_key` |
| Comprobación | El bucket existe y la cuenta puede verlo; si no, `422 library_not_found_at_provider` |
| Subidas | Un `PUT` firmado V4 con `content-type`, válido hasta que caduca el permiso de subida |
| Lecturas | Un `GET` firmado V4, válido durante `READ_URL_SECONDS`; solo `original` |
| Listado | Páginas de hasta 1000 objetos |
| Borrado | Se declara `batch_delete`; los objetos se borran uno tras otro |
| Límites | Una clave que no es de una cuenta de servicio responde `422 credentials_invalid` |

## `azure-blob`

Azure Blob Storage.

| Elemento | Detalle |
|---|---|
| Capacidades | `direct_upload`, `signed_urls`, `attachments`, `batch_delete`, `listing` |
| Bloque | `azure_blob`, en una biblioteca y en un archivo |
| `container` | Dónde está la biblioteca: el contenedor |
| Archivo | `blob`: el nombre del blob |
| Ajustes | `endpoint` (la dirección de la cuenta, para un emulador u otra nube; por defecto la dirección pública de la cuenta en Azure), `prefix` (opcional) |
| Credenciales | `account_name`, `account_key` |
| Comprobación | El contenedor existe y las credenciales pueden verlo; si no, `422 library_not_found_at_provider` |
| Subidas | Una dirección SAS con permisos de creación y escritura, con las cabeceras `x-ms-blob-type: BlockBlob` y `content-type` |
| Lecturas | Una dirección SAS con permiso de lectura, válida durante `READ_URL_SECONDS`; solo `original` |
| Listado | Páginas de hasta 5000 blobs |
| Borrado | Se declara `batch_delete`; los blobs se borran uno tras otro |
| Límites | Una subida lleva como máximo 5000 MiB; un `size_bytes` mayor responde `422 upload_too_large` |

## `webdav`

Cualquier servidor WebDAV, como Nextcloud, ownCloud, Apache, nginx o rclone.

| Elemento | Detalle |
|---|---|
| Capacidades | `attachments`, `listing` |
| Bloque | `webdav`, en una biblioteca y en un archivo |
| `base_path` | Dónde está la biblioteca: una carpeta bajo `base_url` |
| Archivo | `path`: la ruta del contenido dentro de la carpeta |
| Ajustes | `base_url` (una dirección `http` o `https`; obligatorio), `prefix` (opcional) |
| Credenciales | `username`, `password` (o una contraseña de aplicación) |
| Comprobación | La carpeta se crea si no existe y se lee con `PROPFIND` |
| Subidas | A través del servicio; las carpetas que faltan se crean |
| Lecturas | Se transmiten a través del servicio |
| Listado | Recorre las carpetas una a una |
| Límites | Las peticiones piden respuestas sin comprimir, así que los tamaños son los reales |

## `bunny-storage`

Bunny Storage, un almacén de archivos.

| Elemento | Detalle |
|---|---|
| Capacidades | `signed_urls`, `attachments`, `listing` |
| Bloque | `bunny_storage`, en una biblioteca y en un archivo |
| `storage_zone` | Dónde está la biblioteca: la zona de almacenamiento |
| Archivo | `path`: la ruta del contenido dentro de la zona |
| Ajustes | `storage_endpoint` (la dirección de la API de almacenamiento de la región de la zona; por defecto, la dirección de almacenamiento principal de Bunny), `pull_zone_url` (la dirección de la pull zone que sirve la zona; opcional), `prefix` (opcional) |
| Credenciales | `password` (la contraseña de la zona); `token_key`, opcional (la clave de autenticación por token de la pull zone) |
| Comprobación | Un listado de la zona |
| Subidas | A través del servicio |
| Lecturas | Con `pull_zone_url` y `token_key`: una redirección a la pull zone, firmada con un token SHA-256 válido durante `READ_URL_SECONDS`. Sin alguno de los dos: se transmiten a través del servicio |
| Listado | Recorre las carpetas una a una |
| Otros | La suma de comprobación que da el almacén pasa a ser el `sha256` del archivo |

## `bunny-stream`

Bunny Stream, un proveedor de vídeos.

| Elemento | Detalle |
|---|---|
| Capacidades | `direct_upload`, `resumable_upload`, `signed_urls`, `renditions`, `attachments`, `webhooks`, `copy_from_url`, `listing` |
| Bloque | `bunny_stream`, en una biblioteca y en un archivo |
| `library_id` | Dónde está la biblioteca: el número de la biblioteca de vídeos, como `100001` |
| Archivo | `video_id`: el id que Bunny da al vídeo |
| Ajustes | `api_url` (la dirección de la API; por defecto, la de Bunny), `tus_url` (la dirección de las subidas TUS; por defecto, la de Bunny), `cdn_hostname` (el host de la red de distribución de la biblioteca, como `vz-example-100.b-cdn.example.org`; obligatorio para leer), `cdn_scheme` (`https` o `http`; `https`), `collection_id` (una colección en la que se ponen los vídeos nuevos, como máximo 64; opcional), `webhook_signature_header` (la cabecera de la firma de los avisos; `x-bunnystream-signature`) |
| Credenciales | `api_key` (la clave de API de la biblioteca); opcionales, `token_key` (para firmar direcciones de la red de distribución) y `webhook_secret` (para comprobar los avisos) |
| Comprobación | Un listado de un vídeo |
| Creación | Se crea un vídeo con el nombre del archivo como título, en `collection_id` cuando está fijado. El bloque `bunny_stream` del archivo muestra su `video_id` y el `status`, las `available_resolutions` y el `mp4_fallback` de Bunny |
| Subidas | TUS a `tus_url` con las cabeceras `AuthorizationSignature` (SHA-256 de la biblioteca, la clave de API, la caducidad y el vídeo), `AuthorizationExpire`, `VideoId` y `LibraryId` |
| Copia | `source_url` pide a Bunny que descargue el vídeo |
| Disponible | Cuando Bunny termina de codificar (estado 4). Los estados 5 y 6, fallidos, hacen que la comprobación se reintente y terminan en `notification_generated` |
| Variantes | `original`, y `play_<resolution>` por cada resolución disponible cuando la biblioteca conserva copias MP4 |
| Lecturas | Una redirección a `<cdn_scheme>://<cdn_hostname>/<video>/original` o a `/<video>/play_<resolution>.mp4`, firmada con `token_key` durante `READ_URL_SECONDS` cuando está fijado, y sin firmar en otro caso. Sin `cdn_hostname`, `422 library_setting_missing` |
| Adjuntos | Solo `caption`. La clave es el código de idioma en Bunny, y la etiqueta, su nombre. El contenido se lee de la red de distribución como `.vtt` |
| Avisos | HMAC-SHA256 del cuerpo con `webhook_secret`, en hexadecimal, en `webhook_signature_header`, con el prefijo opcional `sha256=`; el cuerpo nombra `VideoLibraryId` y `VideoGuid` |
| Listado | Páginas de hasta 1000 vídeos, ordenados por fecha; los subtítulos se adoptan |
| Límites | Bunny no tiene carpetas: la carpeta de un archivo solo existe en el servicio. El tipo de medio de un vídeo es `video/mp4` |

## Tipos de medio deducidos de los nombres

Cuando un almacén no da el tipo de medio de un objeto encontrado por una sincronización, se deduce de la extensión de su nombre:

| Extensiones | Tipo de medio |
|---|---|
| `mp4`, `m4v`, `mov`, `webm`, `mkv`, `avi` | `video/mp4`, `video/x-m4v`, `video/quicktime`, `video/webm`, `video/x-matroska`, `video/x-msvideo` |
| `mp3`, `m4a`, `wav`, `ogg`, `flac` | `audio/mpeg`, `audio/mp4`, `audio/wav`, `audio/ogg`, `audio/flac` |
| `pdf`, `doc`, `docx`, `odt`, `rtf`, `txt` | `application/pdf`, `application/msword`, los tipos de Word y OpenDocument, `application/rtf`, `text/plain` |
| `vtt`, `srt`, `json` | `text/vtt`, `application/x-subrip`, `application/json` |
| `png`, `jpg`, `jpeg`, `webp` | `image/png`, `image/jpeg`, `image/webp` |
| Cualquier otra | `application/octet-stream` |
