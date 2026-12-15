---
title: Bibliotecas y proveedores
summary: Qué es una biblioteca, qué es un módulo de proveedor, qué puede y qué no puede hacer cada uno de los siete módulos, cómo se organiza el contenido en el proveedor y cómo se guardan las credenciales con una clave maestra o con secretos montados.
order: 20
---

El servicio guarda los archivos en *proveedores*, los servicios de almacenamiento que contienen el contenido. A cada proveedor se llega a través de un *módulo de proveedor*, y los archivos se agrupan en *bibliotecas*. Esta página explica estas tres ideas y cómo se guardan las credenciales de una biblioteca.

## Bibliotecas

Una *biblioteca* es un contenedor de archivos en un proveedor: un bucket de S3 o de Google Cloud Storage, un contenedor de Azure, una zona de almacenamiento de Bunny Storage, una biblioteca de vídeos de Bunny Stream, una carpeta de un servidor WebDAV o un directorio del disco local. Primero existe en el proveedor; después el servicio la *registra*.

Una biblioteca se nombra en todas partes con dos cosas: su `provider`, el nombre del módulo que llega a ella, y su `external_id`, lo que la identifica en ese proveedor, como el nombre de un bucket o el id de una biblioteca de vídeos. Las dos juntas son una biblioteca y ninguna otra, y no cambian nunca. Las rutas las escriben como `/v1/libraries/{provider}/{external_id}`, los eventos y los archivos como `"library": { "provider": …, "external_id": … }`, y las listas de bibliotecas de las claves y los tokens como `<provider>/<external id>`. El `external_id` no tiene espacios ni barras y no es `.` ni `..`; cualquier otro carácter que una dirección no admite tal cual va codificado con porcentaje.

Una biblioteca tiene dos clases de campos:

| Campos | Significado | Ejemplo |
|---|---|---|
| `provider`, `external_id`, `name` | Lo que comparten todos los proveedores: el nombre del módulo, lo que identifica la biblioteca allí y un nombre para las personas | `s3`, `media-example`, `Media` |
| El bloque del proveedor | Lo que es propio del proveedor, bajo el nombre del proveedor y con sus palabras: dónde está la biblioteca allí y los *ajustes* de su módulo | `"s3": { "bucket": "media-example", "region": "eu-west-1" }` |

Así, la biblioteca `s3/media-example` es el bucket `media-example` al que se llega a través del módulo de S3, y `bunny-stream/100001` la biblioteca de vídeos `100001` de Bunny Stream, que lo dice en `"bunny_stream": { "library_id": "100001" }`. Cada módulo tiene su bloque y su palabra para el lugar donde está una biblioteca, y ese campo del bloque es el `external_id` de la biblioteca:

| Módulo | Bloque | Dónde está la biblioteca |
|---|---|---|
| `local` | `local` | `directory` |
| `s3` | `s3` | `bucket` |
| `gcs` | `gcs` | `bucket` |
| `azure-blob` | `azure_blob` | `container` |
| `webdav` | `webdav` | `base_path` |
| `bunny-storage` | `bunny_storage` | `storage_zone` |
| `bunny-stream` | `bunny_stream` | `library_id` |

El resto del bloque son los ajustes del módulo, como la región de un bucket o un prefijo bajo el que se escribe cada clave. Se comprueban contra el módulo cuando se escriben; un ajuste desconocido se rechaza. El lugar donde está una biblioteca en su proveedor no cambia nunca: otro lugar es otra biblioteca, con otra dirección. Un cliente que solo gestiona archivos puede ignorar el bloque; pasar a otro proveedor es registrar otra biblioteca, y las rutas solo cambian en las dos piezas que la nombran.

Eliminar una biblioteca (`DELETE /v1/libraries/{provider}/{external_id}`) elimina del servicio la biblioteca, sus credenciales y los registros de sus archivos, adjuntos y permisos. El contenido del proveedor no se toca.

## Módulos de proveedor

Un *módulo de proveedor* es la parte del servicio que habla con un proveedor. Todos los módulos responden a las mismas preguntas: reservar un archivo, dar un permiso de subida, indicar el estado de un archivo, leerlo, borrarlo, firmar una dirección de lectura, guardar adjuntos y listar la biblioteca. Lo que un módulo puede hacer lo declara como *capacidades*:

| Capacidad | Significado |
|---|---|
| `direct_upload` | El cliente envía el contenido directamente al proveedor, con un permiso de subida que firma el módulo |
| `resumable_upload` | Esa subida se puede reanudar tras un corte (TUS) |
| `signed_urls` | El módulo puede firmar una dirección del proveedor para la lectura, de modo que un permiso de lectura redirige a ella |
| `renditions` | El proveedor ofrece versiones del contenido además del original |
| `attachments` | La biblioteca guarda adjuntos |
| `webhooks` | El proveedor envía avisos firmados |
| `batch_delete` | El proveedor borra muchos objetos en una sola llamada |
| `copy_from_url` | El propio proveedor descarga el contenido desde una dirección |
| `listing` | La biblioteca se puede listar, lo que necesita una sincronización |

Una operación que el módulo de una biblioteca no puede hacer responde `501 not_supported`, y `detail` nombra la capacidad. `GET /v1/providers` enumera los módulos de un despliegue, y `GET /v1/providers/{provider}` describe uno: sus capacidades, el nombre de su bloque, el campo que dice dónde están una biblioteca y un archivo en el proveedor, el JSON Schema del bloque con el que se registra una biblioteca y las credenciales que admite. Un cliente puede construir un registro a partir de esa respuesta sin conocer el proveedor de antemano.

| Módulo | `direct_upload` | `resumable_upload` | `signed_urls` | `renditions` | `attachments` | `webhooks` | `batch_delete` | `copy_from_url` | `listing` |
|---|---|---|---|---|---|---|---|---|---|
| `local` | | | | | Sí | | Sí | | Sí |
| `s3` | Sí | | Sí | | Sí | | Sí | | Sí |
| `gcs` | Sí | | Sí | | Sí | | Sí | | Sí |
| `azure-blob` | Sí | | Sí | | Sí | | Sí | | Sí |
| `webdav` | | | | | Sí | | | | Sí |
| `bunny-storage` | | | Sí | | Sí | | | | Sí |
| `bunny-stream` | Sí | Sí | Sí | Sí | Sí | Sí | | Sí | Sí |

`batch_delete` lo declaran los módulos local, de S3, de Google Cloud Storage y de Azure; de ellos, solo S3 envía muchas claves al almacén en una sola llamada (hasta 1000), y los demás borran los objetos uno detrás de otro.

Un despliegue activa los módulos con `PROVIDERS`; por defecto, los siete. Un módulo que no está activado no se puede usar para registrar una biblioteca, y las bibliotecas ya registradas con él responden `422 provider_not_available`.

### Qué hace cada módulo

**`local`**, *Disco local*. Un directorio por biblioteca bajo `LOCAL_STORAGE_ROOT`; `local.directory` debe ser un nombre de directorio sin más. No necesita credenciales, y el directorio se crea cuando se registra la biblioteca. Un disco no puede firmar una dirección, así que el contenido pasa por el servicio en ambos sentidos. Las escrituras van primero a un archivo temporal y se renombran cuando están completas, de modo que una subida cortada no deja nada a medio escribir. Sirve para pruebas y para instalaciones en una sola máquina; todos los procesos que leen o escriben la biblioteca (la API y el `worker`) deben ver el mismo directorio.

**`s3`**, *S3 y almacenes de objetos compatibles*: Amazon S3 y cualquier almacén que hable su API, como MinIO, Cloudflare R2, Wasabi o SeaweedFS. La biblioteca es un bucket; `endpoint` indica el almacén cuando no es Amazon, y `force_path_style` escribe el bucket en la ruta en lugar de en el nombre del host, algo que necesitan muchos almacenes compatibles. Las subidas son direcciones `PUT` firmadas y las lecturas direcciones `GET` firmadas, así que ningún byte pasa por el servicio. Una subida firmada lleva como máximo 5 GiB. Los borrados envían 1000 claves por llamada.

**`gcs`**, *Google Cloud Storage*, con su propia API. La biblioteca es un bucket y la credencial es la clave JSON de una cuenta de servicio. Las subidas y las lecturas usan direcciones firmadas V4. `api_endpoint` dirige el módulo a otra dirección, y `emulator: true` está pensado solo para un emulador local.

**`azure-blob`**, *Azure Blob Storage*. La biblioteca es un contenedor; las credenciales son el nombre de la cuenta de almacenamiento y una de sus claves. Las subidas y las lecturas usan direcciones SAS (firmas de acceso compartido) que caducan; una subida lleva como máximo 5000 MiB, enviada con la cabecera `x-ms-blob-type: BlockBlob`. `endpoint` dirige el módulo a un emulador o a otra nube.

**`webdav`**, cualquier servidor *WebDAV*, como Nextcloud, ownCloud, Apache, nginx o rclone. La biblioteca es una carpeta bajo `base_url`, que se crea si hace falta; las credenciales son un usuario y su contraseña, o una contraseña de aplicación. WebDAV no puede firmar una dirección, así que el contenido pasa por el servicio en ambos sentidos. El listado recorre las carpetas una a una.

**`bunny-storage`**, *Bunny Storage*. La biblioteca es una zona de almacenamiento y la credencial es su contraseña; `storage_endpoint` es la dirección de la región de la zona. El almacén no puede firmar una subida, así que las subidas pasan por el servicio. Las lecturas redirigen a una dirección firmada de la pull zone de la zona cuando están fijados tanto el ajuste `pull_zone_url` como la credencial `token_key` (la clave de autenticación por token de la pull zone); si no, las lecturas también pasan por el servicio. El almacén da una suma de comprobación de cada objeto, que pasa a ser el `sha256` del archivo.

**`bunny-stream`**, *Bunny Stream*, un proveedor de vídeos. La biblioteca es una biblioteca de vídeos y la credencial es su clave de API. Crear un archivo crea un vídeo; el cliente lo sube con TUS directamente a Bunny, con una firma que caduca; Bunny también puede descargar un vídeo desde una dirección. Bunny codifica cada vídeo: un archivo pasa a `available` cuando termina la codificación, y el estado propio de Bunny, las resoluciones y si existen copias MP4 se muestran en el bloque `bunny_stream` del archivo, con el `video_id` que Bunny da al vídeo. Cuando la biblioteca guarda copias MP4, estas son variantes llamadas `play_<resolution>`, como `play_720p`. Las lecturas van a la red de distribución que indica `cdn_hostname`, firmadas con `token_key` cuando está fijada. Su único tipo de adjunto es `caption`: un subtítulo se sube a Bunny con la clave como código de idioma. Los avisos de Bunny se comprueban con un HMAC del cuerpo, usando la credencial `webhook_secret`. En Bunny no existen las carpetas: la carpeta de un archivo solo vive en el servicio, y los archivos adoptados por una sincronización no tienen ninguna.

[Proveedores](page:reference/providers) enumera los ajustes, las credenciales y los límites de cada módulo.

## Cómo se organiza el contenido

Los almacenes de objetos (`local`, `s3`, `gcs`, `azure-blob`, `webdav`, `bunny-storage`) comparten una misma organización bajo el `prefix` opcional de la biblioteca:

| Clave | Qué contiene |
|---|---|
| `files/<uuid>/content` | El contenido de un archivo creado por el servicio |
| `files/<uuid>/attachments/<kind>/<key>` | Sus adjuntos |
| `.file-manager/attachments/<fingerprint>/<kind>/<key>` | Los adjuntos de un archivo adoptado del almacén, cuya clave no eligió el servicio |

Los archivos creados en el proveedor fuera del servicio conservan sus propias claves; una sincronización los adopta con el nombre y la carpeta que da su clave. Bunny Stream guarda cada archivo como un vídeo nombrado por el identificador propio de Bunny.

## Credenciales

Una biblioteca de cualquier módulo salvo `local` necesita credenciales, que se escriben con `PUT /v1/libraries/{provider}/{external_id}/credentials` y nunca se devuelven. Antes de guardarlas, el servicio comprueba que abren la biblioteca: una llamada al proveedor que debe tener éxito. La respuesta, y cada lectura de la biblioteca, solo indica el nombre de cada credencial, de dónde viene, cuándo se fijó y, para un valor de al menos 12 caracteres, sus cuatro últimos caracteres.

Una credencial se da de una de estas dos formas:

| Forma | Se escribe como | Se guarda como | Se lee |
|---|---|---|---|
| Un valor | El propio secreto | Cifrado con AES-256-GCM bajo la clave maestra, en la tabla `file_manager.library_credential` | Se descifra cuando lo necesita una llamada al proveedor, solo para esa llamada |
| Una referencia | `secret:<name>` | Solo el nombre | Del archivo `<name>` de `SECRETS_DIR`, cada vez que se usa |

La *clave maestra* son 32 bytes aleatorios en base64, en el archivo que indica `SECRET_MASTER_KEY_FILE`, que nunca entra en la base de datos. La API y el `worker` la leen al arrancar y se niegan a arrancar cuando no tiene 32 bytes. Por tanto, una base de datos robada no da ninguna credencial. Perder la clave maestra supone perder todas las credenciales escritas como valor: vuelva a dar sus credenciales a las bibliotecas.

Una referencia es adecuada para una plataforma con su propio almacén de secretos, como los secretos de Kubernetes montados como archivos: el secreto se cambia en la plataforma y se lee en su siguiente uso, sin nada que reescribir en el servicio. Una referencia nombra un archivo de `SECRETS_DIR` con letras, dígitos, `.`, `_` y `-`; un salto de línea final en el archivo se ignora.

Las credenciales se fijan de nombre en nombre: escribir algunas deja las demás como estaban. Una credencial obligatoria que nunca se ha fijado y que falta en la petición responde `400`. Rotar una credencial es volver a escribirla. [Registrar una biblioteca](page:guides/register-a-library) muestra las llamadas.
