---
title: Errores
summary: Todos los códigos de problema que responde la API HTTP y todos los códigos de motivo de las respuestas a las órdenes y de las alertas, qué significa cada uno, si merece la pena volver a intentarlo y qué hacer.
order: 40
---

El servicio informa de los fallos de dos formas: una llamada HTTP rechazada con un *problema*, y una orden del bus respondida con un *código de motivo*. Un trabajo en segundo plano que agota sus intentos también genera una alerta con un código de motivo. Esta página los enumera todos.

## La forma de un problema

Toda llamada rechazada responde con el tipo de contenido `application/problem+json`:

```json
{
  "type": "https://files.example.org/problems/grant-gone",
  "title": "Gone",
  "status": 410,
  "code": "grant_gone",
  "detail": "The read grant expired.",
  "reason": "expired"
}
```

| Campo | Significado |
|---|---|
| `type` | Se construye a partir del código: `PUBLIC_BASE_URL`, después `/problems/` y después el código con `_` escrito como `-` |
| `title` | Se construye a partir del estado HTTP, y es el mismo para todos los códigos de ese estado. Véase la tabla siguiente |
| `status` | El estado HTTP |
| `code` | Un código estable, pensado para los programas. Decida a partir de este campo |
| `detail` | Lo que ocurrió, con palabras. Puede cambiar entre versiones, y se omite cuando no hay nada que añadir |
| `reason` | Solo en algunos `410`: por qué el objeto ya no funciona, como un código breve con el que decidir |

Un `503` y un `429` llevan además la cabecera `Retry-After`, en segundos.

| Estado | `title` |
|---|---|
| 400 | `Invalid request` |
| 401 | `Unauthorized` |
| 403 | `Forbidden` |
| 404 | `Not found` |
| 409 | `Conflict` |
| 410 | `Gone` |
| 412 | `Precondition failed` |
| 413 | `Payload too large` |
| 414 | `URI too long` |
| 415 | `Unsupported media type` |
| 416 | `Range not satisfiable` |
| 422 | `Unprocessable request` |
| 429 | `Too many requests` |
| 501 | `Not supported` |
| 502 | `Provider error` |
| 503 | `Unavailable` |
| Cualquier otro estado de 500 o más | `Internal error` |
| Cualquier otro estado por debajo de 500, como 405 | `Error` |

Un problema nunca lleva una traza de pila, datos internos ni el mensaje de un proveedor.

## Códigos de problema

| Estado | `code` | Significado | Reintentar | Qué hacer |
|---|---|---|---|---|
| 400 | `invalid_request` | Un cuerpo, una ruta o una consulta no se ajustan al contrato, contienen un campo que no figura en él, un `uuid` no es un uuid, un cursor no lo escribió el servicio, el lugar de una biblioteca nueva en su proveedor tiene espacios o barras, el bloque de un proveedor falta, es de otro proveedor o contiene un ajuste desconocido, el nombre de una credencial es desconocido, falta una credencial obligatoria, una clave saldría de una biblioteca local, un `prefix` tiene una parte vacía, `.` o `..`, un texto tiene un carácter NUL o UTF-16 roto, `page` o `limit` no están escritos en dígitos decimales, un filtro de lista no se puede aplicar (`folder`, `media_type`), un contenido base64 no es base64, o la propia dirección está mal formada. `detail` nombra el primer problema | No | Corrija la llamada |
| 401 | `unauthorized` | No hay credencial, o la que hay es desconocida, incorrecta, ha caducado o está desactivada | No | Compruebe la clave o el token, y el archivo de claves |
| 401 | `invalid_signature` | Un aviso de un proveedor cuya firma no corresponde a su cuerpo | No | Compruebe el `webhook_secret` de la biblioteca y la cabecera |
| 403 | `insufficient_scope` | A la credencial le falta el ámbito de la ruta, que nombra `detail` | No | Use una credencial con ese ámbito |
| 403 | `forbidden` | Rechazada por el framework antes de llegar al servicio | No | Compruebe la llamada |
| 404 | `not_found` | La biblioteca, el archivo, la carpeta, el adjunto, la variante, la tarea, la subida o el contenido no existen, o la credencial no puede verlos; también una ruta desconocida | No | Compruebe el identificador y las bibliotecas de la credencial |
| 404 | `grant_not_found` | Ningún permiso de lectura tiene este token o este `uuid`, o su archivo no se puede ver | No | Compruebe el token |
| 405 | `method_not_allowed` | La ruta no admite ese método | No | Use el método del contrato |
| 409 | `library_exists` | Ese bucket, contenedor, zona, carpeta o biblioteca de vídeo del proveedor ya está registrado | No | Cámbiela con `PATCH` |
| 409 | `file_not_available` | Un permiso de lectura para un archivo cuyo contenido no ha llegado | Sí, más tarde | Espere a `file_available` |
| 409 | `file_already_available` | Una subida a través del servicio para un archivo cuyo contenido ya había llegado | No | Cree un archivo nuevo para un contenido nuevo |
| 409 | `upload_in_progress` | Una subida a través del servicio mientras otra petición envía la misma | Sí, cuando termine la otra | Envíela desde un solo sitio; si la otra falla, vuelva a enviarla |
| 409 | `folder_not_empty` | Una carpeta que todavía contiene archivos, directamente o por debajo | No | Mueva o borre antes sus archivos |
| 410 | `grant_gone` | El permiso de lectura ya no funciona; `reason` es `expired`, `revoked`, `exhausted` o `file_unavailable` | No | Pida un permiso nuevo |
| 410 | `file_deleted` | El archivo se borró, dentro de `RETENTION_DELETED_RECORD_DAYS`; `reason` es `deleted` | No | Nada: ya no existe |
| 412 | `precondition_failed` | No se cumplió el `If-Match` o el `If-None-Match` de un adjunto | No | Vuelva a leerlo y decida |
| 413 | `payload_too_large` | Una subida a través del servicio por encima de `PROXY_UPLOAD_MAX_BYTES`, o un cuerpo JSON por encima de `BODY_LIMIT_BYTES` | No | Envíe menos, o suba el límite |
| 414 | `uri_too_long` | Un segmento de la dirección es más largo de lo que admite el enrutador | No | Acórtelo |
| 415 | `unsupported_media_type` | Un cuerpo que no es `application/json` en una ruta que recibe JSON | No | Envíe JSON |
| 416 | `range_not_satisfiable` | El `Range` de una lectura transmitida cae fuera del contenido; `Content-Range` da su tamaño, y no se gasta ningún uso del permiso | No | Pida un rango dentro de él |
| 422 | `provider_not_available` | El módulo de la biblioteca no está en `PROVIDERS` | No | Actívelo |
| 422 | `upload_too_large` | `size_bytes` supera el límite del proveedor (5 GiB en S3, 5000 MiB en Azure) o `PROXY_UPLOAD_MAX_BYTES` en las subidas a través del servicio | No | Divida el contenido, o use otro módulo |
| 422 | `upload_body_not_raw` | Una subida a través del servicio enviada como JSON | No | Envíe el contenido en bruto, con su tipo de medio |
| 422 | `source_url_invalid` | `source_url` no es una dirección válida, o lleva un usuario o una contraseña | No | Corrija la dirección |
| 422 | `source_url_not_https` | `source_url` no es HTTPS | No | Use HTTPS |
| 422 | `source_url_unresolvable` | El host de `source_url` no se resuelve | Quizá | Compruebe el host |
| 422 | `source_host_not_allowed` | El host no está en `SOURCE_URL_ALLOWED_HOSTS`, o se resuelve a una dirección privada | No | Use un host público permitido |
| 422 | `secret_store_not_configured` | Una credencial `secret:<name>` sin `SECRETS_DIR` | No | Fije `SECRETS_DIR` |
| 422 | `secret_not_found` | No hay ningún archivo con ese nombre en `SECRETS_DIR` | No | Créelo |
| 422 | `library_not_found_at_provider` | Google Cloud Storage o Azure: el bucket o el contenedor no existe, o las credenciales no pueden verlo | No | Compruebe el nombre y los permisos |
| 422 | `credentials_invalid` | Google Cloud Storage: `service_account_json` no es una clave JSON de una cuenta de servicio | No | Entregue la clave entera |
| 422 | `bunny_account_not_configured` | Una ruta de Bunny bajo `/v1/providers` sin `BUNNY_ACCOUNT_KEY` | No | Ponga `BUNNY_ACCOUNT_KEY` |
| 422 | `bunny_name_rejected` | Bunny rechazó el nombre de una biblioteca de vídeo o zona de almacenamiento nueva | No | Elija otro nombre |
| 422 | `library_setting_missing` | Una biblioteca de Bunny Stream sin `cdn_hostname` a la que se pide leer | No | Fije `cdn_hostname` en su bloque `bunny_stream` |
| 422 | `library_place_fixed` | Un cambio de una biblioteca cuyo bloque nombra otro bucket, contenedor, zona, carpeta o biblioteca de vídeo | No | Registre otra biblioteca |
| 422 | `attachment_too_large` | Un adjunto de más de 5 MiB una vez decodificado | No | Redúzcalo |
| 422 | `attachment_kind_not_supported` | Bunny Stream y un adjunto de un tipo distinto de `caption` | No | Use `caption`, u otra biblioteca |
| 429 | `rate_limited` | Más de `RATE_LIMIT_PER_MINUTE` peticiones por minuto de una identidad, o de autenticaciones fallidas o peticiones sin credencial desde una dirección, o más de `WEBHOOK_RATE_LIMIT_PER_MINUTE` avisos por minuto desde una dirección sobre una biblioteca | Sí | Espere `Retry-After` y vuelva a intentarlo |
| 500 | `internal_error` | Un error que el servicio no esperaba; se escribe en el registro de la API | Quizá | Consulte el registro; informe del error |
| 501 | `not_supported` | Al módulo de la biblioteca le falta la capacidad que nombra `detail` | No | Use otra biblioteca, u otra forma |
| 502 | `provider_error` | El proveedor rechazó la llamada de un modo que reintentar no cambia, como un 403 o un 400; `detail` nombra la operación | No | Consulte `operations.provider_call`; compruebe las credenciales y los ajustes |
| 503 | `provider_unavailable` | El proveedor falló de un modo que puede pasar (un tiempo agotado, una transferencia atascada, un 429, un 5xx) después de que el servicio lo intentara `PROVIDER_MAX_ATTEMPTS` veces | Sí, tras `Retry-After` | Vuelva a intentarlo; consulte `operations.provider_call` si persiste |

En un lote, un archivo que el proveedor no consigue borrar se notifica con `status: rejected` y su `code`, normalmente `provider_error`, y la llamada responde `200`. Un adjunto de un lote cuya condición no se cumple se notifica con `status: precondition_failed`.

## Códigos de motivo de las respuestas a las órdenes

Las respuestas a las órdenes llevan `failure` con `reason_code`, `message` (para las personas; nunca se interpreta) y `retryable` (si la misma orden podría salir bien si se envía de nuevo más tarde).

### `read_grant_refused`

| `reason_code` | Reintentable | Significado | Qué hacer |
|---|---|---|---|
| `file_not_found` | No | No existe ese archivo | Compruebe el `uuid` |
| `file_not_available` | No | El archivo falló o caducó; su contenido no estará disponible. Una orden para un archivo cuyo contenido no ha llegado, o que su proveedor prepara, no se rechaza: espera | Vuelva a subir el contenido como un archivo nuevo, o pida al proveedor que lo prepare de nuevo y espere a `file_available` |
| `invalid_order` | No | La orden no sigue su esquema; `message` nombra los primeros problemas | Corrija la orden |
| `no_audio` | No | `rendition: audio` y ninguna variante del archivo tiene audio | Pida `original` |
| `rendition_not_found` | No | El archivo no tiene ninguna variante con esa clave | Pida `original`, o `audio` |
| `retries_exhausted` | Sí | El trabajo falló en todos sus intentos, por ejemplo porque el proveedor no respondió | Envíe una orden nueva más tarde |

### `attachment_refused`

| `reason_code` | Reintentable | Significado | Qué hacer |
|---|---|---|---|
| `manual_exists` | No | `replace: generated_only` y una persona escribió el adjunto | Déjelo, o use `always` si es lo que pretende |
| `exists` | No | `replace: never` y ya hay uno | Nada, u otro `replace` |
| `superseded` | No | El adjunto guarda una escritura pedida después de esta orden, por `fired_at`, mediante otra orden o la API | Nada: hay uno más reciente |
| `file_not_found` | No | No existe ese archivo | Compruebe el `uuid` |
| `invalid_attachment` | No | El adjunto no sigue su esquema (también un base64 que no es base64, o un texto con un carácter NUL o UTF-16 roto), ocupa más de 5 MiB o la biblioteca no puede guardarlo, como un tipo distinto de `caption` en Bunny Stream; `message` indica cuál | Corrija el adjunto |
| `invalid_order` | No | La orden en sí no sigue su esquema | Corrija la orden |
| `retries_exhausted` | Sí | El trabajo falló en todos sus intentos | Envíe una orden nueva más tarde |

## Código de motivo de las alertas

`notification_generated` lleva `details.reason_code: retries_exhausted` cuando cualquier trabajo en segundo plano termina en `FAILED` tras `WORKER_MAX_ATTEMPTS`, con `job_type` y `attempts`. La causa está en el `last_error` del trabajo, en `operations.process_queue`, y en el registro del `worker`.

| `job_type` | Causa habitual |
|---|---|
| `UPLOAD_VERIFICATION` | El proveedor no respondió a las comprobaciones, o un archivo siguió `processing` más de `UPLOAD_VERIFICATION_MAX_HOURS` y una hora |
| `PROVIDER_NOTIFICATION` | El proveedor no respondió cuando se leyó el estado del archivo |
| `LIBRARY_SYNC`, `LIBRARY_SYNC_PAGE` | El proveedor no respondió a un listado; la tarea termina en `failed` |
| `BATCH_UPDATE`, `BATCH_DELETE` | La base de datos o el proveedor fallaron durante el lote; la tarea termina en `failed` |
| `ISSUE_READ_GRANT`, `STORE_ATTACHMENT` | El proveedor no respondió; la orden se responde con `retries_exhausted` |
| `RETENTION_CLEANUP` | La base de datos falló mientras se borraba |
