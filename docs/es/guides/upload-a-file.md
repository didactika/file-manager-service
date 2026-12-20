---
title: Subir un archivo
summary: Cómo crear un archivo y enviar su contenido, en una sola petición de formulario o en dos pasos (directamente al proveedor con un permiso firmado, a través del servicio o copiado por el proveedor desde una dirección), y cómo saber cuándo está disponible.
order: 30
---

La forma más sencilla es una sola petición de formulario con el archivo dentro. Si no, subir un archivo lleva dos pasos: pedir el archivo al servicio y después enviar el contenido como indica la respuesta. Por dónde viaja el contenido depende del módulo de la biblioteca, y lo indica la respuesta del primer paso. Las llamadas necesitan `files:write`.

```bash
export FM=https://files.example.org
export AUTH="authorization: Bearer fmk_ingest.…"
```

## En una sola petición

`POST /v1/libraries/{provider}/{external_id}/files/upload` crea el archivo y recibe su contenido en la misma petición `multipart/form-data`, con cualquier módulo: el contenido pasa por el servicio, que lo reenvía según llega y nunca lo guarda. Es la forma más sencilla cuando el cliente es un formulario, Postman o un script que no habla TUS.

```bash
curl -H "$AUTH" -X POST $FM/v1/libraries/bunny-stream/100001/files/upload \
  -F name="Lesson 01" -F folder=courses/2026 -F 'metadata={"unit":"01"}' \
  -F file=@lesson-01.mp4
```

| Campo | Obligatorio | Significado |
|---|---|---|
| `file` | Sí | El contenido. Debe ser el **último** campo del formulario |
| `name` | No | El nombre del archivo; si falta, el nombre del archivo enviado |
| `media_type` | No | Su tipo de medio; si falta, el que el cliente declaró para `file` |
| `folder` | No | Una ruta de carpeta como `courses/2026` |
| `metadata` | No | Un objeto JSON de hasta 64 pares de texto, 4 KiB en total |

La respuesta es `201` con `{ "file": … }` cuando el contenido ya está en el proveedor: `available`, o `processing` mientras el proveedor aún lo prepara, como hace Bunny Stream mientras codifica (véase el paso 3). No hay que calcular nada antes, ni siquiera el tamaño.

| Regla | Respuesta si no se cumple |
|---|---|
| El cuerpo es `multipart/form-data` con un archivo en el campo `file` | `400 invalid_request` |
| Los campos van en cualquier orden, antes o después de `file`. Solo `media_type`, si se envía, va antes de `file`: indica cómo se guarda el contenido que viene detrás | `400 invalid_request`, y el archivo se borra |
| Los campos siguen las mismas reglas que en el paso 1 | `400 invalid_request` |
| El contenido es como mucho `PROXY_UPLOAD_MAX_BYTES` (5 GiB) | `413 payload_too_large`, y el archivo se borra |

Las demás formas, más abajo, envían el contenido directamente al proveedor y reanudan una subida cortada; esta no, así que para archivos muy grandes en redes poco fiables es mejor TUS o un `PUT` firmado.

## 1. Pedir el archivo

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/libraries/s3/media-example/files -d '{
  "name": "lesson-01.mp4", "media_type": "video/mp4", "size_bytes": 734003200,
  "folder": "courses/2026", "metadata": { "unit": "01" }
}'
```

| Campo | Obligatorio | Significado |
|---|---|---|
| `name` | Sí | El nombre del archivo, como máximo 1024 caracteres |
| `media_type` | Sí | Su tipo de medio, como `video/mp4` o `application/pdf`. Las subidas firmadas exigen el mismo `content-type` |
| `size_bytes` | No | Su tamaño, cuando se conoce. Permite al servicio rechazar en el acto lo que es demasiado grande |
| `folder` | No | Una ruta de carpeta como `courses/2026`; se crea si es nueva |
| `metadata` | No | Hasta 64 pares de texto, 4 KiB en total |
| `source_url` | No | Copiar el contenido desde esta dirección en lugar de subirlo (la cuarta forma, más abajo) |

La respuesta es `201` con el archivo, `pending_upload`, y el permiso de subida en `upload`. Se publica `file_created`.

```json
{
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "status": "pending_upload", "expires_at": "2026-12-13T08:58:00.000Z", "…": "…" },
  "upload": {
    "protocol": "put",
    "url": "https://media-example.s3.example.org/videos/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e/content?X-Amz-…",
    "headers": { "content-type": "video/mp4" },
    "expires_at": "2026-12-11T09:58:00.000Z"
  }
}
```

Guarde `file.uuid`. Envíe el contenido antes de `upload.expires_at` (`UPLOAD_GRANT_SECONDS`, una hora por defecto), con todas las cabeceras de `upload.headers`. Si el permiso caduca, vuelva a crear el archivo y borre el que se quedó en `pending_upload` (caduca solo pasados `UPLOAD_VERIFICATION_MAX_HOURS`).

## 2. Enviar el contenido

### Directamente a un almacén de objetos

S3, Google Cloud Storage y Azure responden con `protocol: put` y una dirección firmada del almacén. Envíe todo el contenido con un solo `PUT`:

```bash
curl -X PUT -H "content-type: video/mp4" --upload-file lesson-01.mp4 \
  "https://media-example.s3.example.org/videos/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e/content?X-Amz-…"
```

| Módulo | Cabeceras del permiso | Contenido máximo |
|---|---|---|
| `s3` | `content-type` | 5 GiB; un `size_bytes` mayor responde `422 upload_too_large` |
| `gcs` | `content-type` | Lo que permita el almacén |
| `azure-blob` | `x-ms-blob-type: BlockBlob`, `content-type` | 5000 MiB; un `size_bytes` mayor responde `422 upload_too_large` |

El propio almacén responde al `PUT`; el servicio no interviene. Se entera de que el contenido ha llegado por su propia comprobación, cada `UPLOAD_VERIFICATION_INTERVAL_MS` (5 segundos) durante los dos primeros minutos, después cada 15 segundos hasta el cuarto de hora, cada minuto hasta la hora y cada cinco minutos a partir de ahí.

### Directamente a Bunny Stream con TUS

Bunny Stream responde con `protocol: tus`. TUS es un protocolo abierto para subidas que se pueden reanudar tras un corte; use cualquier cliente TUS:

```json
{
  "protocol": "tus",
  "url": "<the TUS address of the library>",
  "headers": {
    "AuthorizationSignature": "<computed by the service>",
    "AuthorizationExpire": "1797073200",
    "VideoId": "e0297f5d-82c3-480c-93fd-2ef0e290799b",
    "LibraryId": "100001"
  },
  "expires_at": "2026-12-11T14:58:00.000Z"
}
```

Indique al cliente `url` como su endpoint y todas las cabeceras de `headers`. La firma permite subir ese único vídeo hasta `AuthorizationExpire`, una hora expresada en segundos desde 1970; la clave de API de la biblioteca nunca llega al cliente. Si se corta la conexión, el cliente reanuda donde se detuvo.

Después, Bunny codifica el vídeo. El archivo pasa a `available` cuando termina la codificación, que tarda más que la subida. El servicio se entera por el aviso de Bunny, cuando la biblioteca tiene un `webhook_secret` y Bunny envía avisos al servicio (véase [Recibir avisos de los proveedores](page:guides/receive-provider-notices)), o por su propia comprobación.

### A través del servicio

El disco local, WebDAV y Bunny Storage no pueden firmar una subida. Responden con `protocol: put` y una dirección del servicio:

```json
{
  "protocol": "put",
  "url": "https://files.example.org/v1/uploads/KzU8htGI_tTSL3YE1imnHNKgU9bHLbSBzjVEonoPPV4",
  "headers": { "content-type": "video/mp4" },
  "expires_at": "2026-12-11T09:58:00.000Z"
}
```

Envíe el contenido en bruto, con su propio tipo de medio, en un solo `PUT` y sin `Authorization`:

```bash
curl -X PUT -H "content-type: video/mp4" --upload-file lesson-01.mp4 \
  "https://files.example.org/v1/uploads/KzU8htGI_tTSL3YE1imnHNKgU9bHLbSBzjVEonoPPV4"
```

```json
{ "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "status": "available" }
```

El token de la dirección es la credencial y funciona una sola vez. El servicio reenvía el contenido al proveedor a medida que llega y nunca lo guarda ni lo tiene entero: un estudio midió 61 MiB más de memoria en el proceso mientras transmitía 1 GiB (véase [Rendimiento](page:studies/performance)). Cuando termina la subida, el servicio lee el estado del archivo en el proveedor y el archivo ya está `available` en la misma respuesta.

| Regla | Respuesta cuando no se cumple |
|---|---|
| El contenido ocupa como máximo `PROXY_UPLOAD_MAX_BYTES` (5 GiB), comprobado sobre `content-length` y mientras se transmite. Con un `size_bytes` superior, el archivo se rechaza al crearlo | `413 payload_too_large`, o `422 upload_too_large` al crearlo |
| El cuerpo va en bruto, no como JSON (`content-type: application/json` se lee como JSON) | `422 upload_body_not_raw` |
| El token es desconocido, ya se usó o ha caducado | `404 not_found` |
| El contenido del archivo ya había llegado | `409 file_already_available` |

Si la subida se corta antes de terminar, el archivo se queda en `pending_upload` y la misma dirección vuelve a funcionar hasta que caduca; mientras una petición envía el contenido, otra recibe `409 upload_in_progress`; envíe de nuevo todo el contenido. El módulo local escribe en un archivo temporal y no conserva nada de una subida cortada.

### Copiado por el proveedor desde una dirección

Cuando el contenido ya está en la web, indique `source_url` en lugar de subirlo:

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/libraries/bunny-stream/100001/files -d '{
  "name": "Lesson 02", "media_type": "video/mp4", "folder": "courses/2026",
  "source_url": "https://archive.example.org/media/lesson-02.mp4"
}'
```

La respuesta contiene el archivo, `pending_upload`, y `upload: null`: el propio proveedor descarga el contenido. Solo pueden hacerlo los módulos con `copy_from_url`, que en esta versión es Bunny Stream; los demás responden `501 not_supported`.

La dirección se comprueba antes de pedir nada al proveedor:

| Regla | `code` cuando no se cumple (`422`) |
|---|---|
| Es una dirección válida sin usuario ni contraseña | `source_url_invalid` |
| Usa HTTPS | `source_url_not_https` |
| Su host se resuelve | `source_url_unresolvable` |
| Se resuelve solo a direcciones públicas, y su host es uno de `SOURCE_URL_ALLOWED_HOSTS` cuando esa lista está fijada | `source_host_not_allowed` |

## 3. Saber cuándo está disponible

| Forma | Cómo |
|---|---|
| Eventos | Escuche `file-manager.file_available`; su `file.uuid` es el que guardó. Véase [Eventos y órdenes](page:guides/events-and-orders) |
| Consulta periódica | `GET /v1/files/{uuid}` hasta que `status` sea `available` |
| Preguntar ya al proveedor | `POST /v1/files/{uuid}/refresh` lee el estado en el proveedor en una sola llamada y responde con el archivo al día |

La comprobación del servicio se rinde tras `UPLOAD_VERIFICATION_MAX_HOURS` (48 horas): un archivo cuyo contenido nunca llegó pasa a `expired`, se elimina lo que el proveedor reservó y se publica `file_expired`. Un vídeo que Bunny no consigue codificar pasa a `failed` y se publica `file_failed`; si se codifica de nuevo en Bunny, pasa a `available`.

## Qué puede fallar

| Respuesta | Causa | Qué hacer |
|---|---|---|
| `400 invalid_request` | Un campo no sigue el contrato: un tipo de medio, una carpeta con `..`, demasiados metadatos, o un campo que el cuerpo no tiene, como `languages` | `detail` nombra el campo |
| `404 not_found` | La biblioteca no está registrada, o la credencial no puede verla | Compruebe el proveedor y el `external_id` de la dirección, y las bibliotecas de la credencial |
| `422 upload_too_large` | `size_bytes` supera el límite del proveedor o de `PROXY_UPLOAD_MAX_BYTES` | Divida el contenido, o suba el límite de las subidas a través del servicio |
| `422 provider_not_available` | El módulo de la biblioteca no está activado | Actívelo en `PROVIDERS` |
| `501 not_supported` | `source_url` con un módulo que no puede copiar | Suba el contenido en su lugar |
| `502 provider_error` | El proveedor no reservó el archivo o no firmó el permiso | Compruebe las credenciales de la biblioteca; vuelva a intentarlo |
| El `PUT` firmado responde `403` en el almacén | El permiso caducó, o el `content-type` es distinto del del permiso | Envíe las cabeceras del permiso, antes de que caduque |
| El archivo se queda en `pending_upload` o `processing` | El contenido no llegó al proveedor, o Bunny todavía está codificando | Compruebe la subida; `POST …/refresh`; busque `notification_generated` |
