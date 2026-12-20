---
title: Resolución de problemas
summary: De un síntoma a su causa y a lo que hay que hacer, para el arranque de los procesos, el acceso, las bibliotecas, las subidas, las lecturas, los adjuntos, las sincronizaciones, los avisos de los proveedores y los mensajes del bus.
order: 140
---

Cada tabla va de lo que se observa a su causa y a lo que hay que hacer. [Errores](page:reference/errors) enumera todos los códigos; [Operación](page:guides/operations) indica dónde mirar.

Tres lugares responden a la mayoría de las preguntas:

| Dónde | Qué indica |
|---|---|
| El registro de cada proceso | Por qué un proceso no arrancó, por qué falló un trabajo, por qué se rechazó un mensaje |
| `GET /v1/operations/queue` | Si el trabajo en segundo plano avanza |
| `operations.provider_call` | Qué respondió cada proveedor |

## Arranque

| Síntoma | Causa | Qué hacer |
|---|---|---|
| Un proceso se detiene con `The <runtime> environment is not usable:` y una lista | Falta una variable o tiene un valor incorrecto | Corrija cada línea de la lista; cada una nombra la variable |
| `PUBLIC_BASE_URL: …` en la API o en el `worker` | Es obligatoria en ambos | Fíjela con la dirección pública de la API |
| `set AUTH_KEYS_FILE, AUTH_JWT_ISSUER or both` | La API no tiene forma de aceptar credenciales | Fije al menos una |
| `AUTH_JWT_AUDIENCE is required with AUTH_JWT_ISSUER`, o la dirección JWKS o el archivo de clave | Un emisor sin lo que necesita | Fije la audiencia y `AUTH_JWT_JWKS_URL` o `AUTH_JWT_PUBLIC_KEY_FILE` |
| `SECRET_MASTER_KEY_FILE must hold 32 random bytes in base64` | El archivo de la clave maestra es incorrecto | Escriba 32 bytes aleatorios en base64, como `openssl rand -base64 32`; si las credenciales se escribieron con otra clave, use esa |
| La API o el `worker` se detienen al leer `SECRET_MASTER_KEY_FILE` | El archivo no existe o el usuario del contenedor no puede leerlo | Móntelo con permiso de lectura |
| `EVENT_… (<file>) could not be read` | Se indica un archivo de clave para los mensajes, pero falta o está dañado | Corrija el archivo o quite la variable |
| `EVENT_SIGNATURE_CHECK needs EVENT_TRUSTED_KEYS_FILE` | Una comprobación sin claves de confianza | Fije el archivo, o la comprobación a `off` |
| `PROVIDERS: …` | Un nombre que no es un módulo de esta versión | Use `local`, `s3`, `gcs`, `azure-blob`, `webdav`, `bunny-stream`, `bunny-storage` |
| `EXTENSION_MODULES: there is no extension called <name>` | Una extensión incluida en la lista pero ausente de la imagen | Quítela de la lista, o construya la imagen con ella |
| `Database unreachable, retrying…` cinco veces, y después la salida | PostgreSQL no responde en esa dirección | Compruebe `DATABASE_URL` o las variables `DB_*`, y la red |
| La API responde `500` en todas las rutas que leen tablas | No se ejecutó la migración | Ejecute la imagen de migración de la misma versión |
| La migración registra `pg_trgm could not be created` | El usuario de la base de datos no puede crear la extensión `pg_trgm` | No falla nada: la búsqueda por nombre coincide entonces con el principio del nombre. Para buscar cualquier parte del nombre, pida a un administrador que ejecute `CREATE EXTENSION pg_trgm WITH SCHEMA file_manager;` y `CREATE INDEX file_name_idx ON file_manager.file USING GIN (name file_manager.gin_trgm_ops);`; el servicio usa el índice en diez minutos, sin reiniciar |

## Acceso

| Síntoma | Causa | Qué hacer |
|---|---|---|
| Todas las claves responden `401 unauthorized`, y el registro de la API dice `The keys file could not be read; the previous keys stay` | El archivo de claves no es JSON válido, o a una entrada le falta un campo o tiene uno no permitido | Corrija el archivo; cada entrada necesita `id`, `hash`, `scopes` y `libraries` |
| Una clave responde `401` | Está mal escrita, es desconocida, ha caducado o está desactivada, o el archivo aún no se ha leído | Compruebe la entrada; espere `AUTH_KEYS_RELOAD_SECONDS` tras un cambio |
| Un token responde `401` | Emisor o audiencia incorrectos, caducado, firmado con un algoritmo que no está en `AUTH_JWT_ALGORITHMS`, o sin `sub` o `exp` | Compare el token con los ajustes |
| `403 insufficient_scope` | A la credencial le falta el ámbito que nombra `detail` | Concédale el ámbito |
| `404` en una biblioteca que existe | La credencial no puede verla | Añada la biblioteca a `libraries` como `<provider>/<external id>`, o use `"*"` |
| Un token no ve ninguna biblioteca | No tiene un claim de bibliotecas | Pida al emisor que añada `libraries`, o fije `AUTH_JWT_LIBRARIES_CLAIM` al claim que usa |
| `429 rate_limited` | Más de `RATE_LIMIT_PER_MINUTE` peticiones por minuto de una identidad, o de autenticaciones fallidas o peticiones sin credencial desde una dirección | Reduzca el ritmo, o suba el límite |
| Todos los clientes quedan limitados a la vez | La API está detrás de un proxy y cuenta la dirección del proxy | Fije `TRUST_PROXY=true`, solo detrás de un proxy que usted controle |

## Bibliotecas

| Síntoma | Causa | Qué hacer |
|---|---|---|
| `422 provider_not_available` | El módulo no está en `PROVIDERS` | Actívelo y reinicie la API y el `worker` |
| `400 … <block>.<name>`, como `s3.region` | Un ajuste del bloque del proveedor es desconocido o de un tipo incorrecto | Véase [Proveedores](page:reference/providers) |
| `502 provider_error` al fijar las credenciales | El proveedor las rechazó o no respondió | Compruebe los valores, la región o el endpoint, y la red entre el servicio y el proveedor |
| `422 secret_not_found` o `secret_store_not_configured` | Una referencia a un secreto que no está montado | Monte el archivo en el `SECRETS_DIR` de la API y del `worker` |
| Todas las llamadas a una biblioteca responden `500` tras cambiar la clave maestra | Las credenciales escritas con la clave antigua ya no se pueden descifrar | Vuelva a poner la clave antigua, o fije de nuevo las credenciales de cada biblioteca |
| Una biblioteca local funciona en la API, pero el `worker` no encuentra sus archivos | La API y el `worker` no comparten `LOCAL_STORAGE_ROOT` | Monte el mismo volumen en ambos |

## Subidas

| Síntoma | Causa | Qué hacer |
|---|---|---|
| El `PUT` firmado responde `403` en el almacén | El permiso caducó, o una cabecera es distinta de `upload.headers` | Envíe todas las cabeceras del permiso antes de `expires_at` |
| `PUT /v1/uploads/{token}` responde `404` | El token ya se usó o está mal escrito, o el permiso caducó | Vuelva a crear el archivo |
| `422 upload_body_not_raw` | El contenido se envió como JSON | Envíelo en bruto con su propio tipo de medio |
| `413 payload_too_large` | Más de `PROXY_UPLOAD_MAX_BYTES`, o un proxy delante limita los cuerpos | Suba el límite, en el servicio y en el proxy |
| `409 file_already_available` | El contenido de ese archivo ya había llegado | Nada; cree otro archivo para un contenido nuevo |
| `422 upload_too_large` al crear | `size_bytes` supera 5 GiB en S3, 5000 MiB en Azure, o `PROXY_UPLOAD_MAX_BYTES` | Divida el contenido, o use otro módulo |
| `422 source_host_not_allowed`, `source_url_not_https`, `source_url_unresolvable` | `source_url` no supera las comprobaciones | Use una dirección HTTPS pública, incluida en `SOURCE_URL_ALLOWED_HOSTS` cuando esa lista está fijada |
| El archivo se queda en `pending_upload` tras una subida directa | El `worker` no está en marcha, o el contenido no llegó | Compruebe el `worker` y la cola; `POST /v1/files/{uuid}/refresh` |
| Un archivo de Bunny Stream se queda mucho tiempo en `processing` | Bunny todavía está codificando | Espere; un vídeo del que Bunny desiste pasa a `failed` con `file_failed`, y a `available` cuando se codifica de nuevo en Bunny |
| Un archivo pasa a `expired` | Su contenido no llegó dentro de `UPLOAD_VERIFICATION_MAX_HOURS` | Vuelva a crearlo y súbalo a tiempo |

## Lecturas

| Síntoma | Causa | Qué hacer |
|---|---|---|
| `409 file_not_available` al crear un permiso | El archivo no está `available` | Espere a `file_available`; uno `failed` con `provider_processing_failed` lo estará cuando su proveedor lo prepare de nuevo; uno con `upload_rejected`, o `expired`, nunca |
| `410 grant_gone` | El permiso se revocó, caducó, agotó sus usos o su archivo ya no está; `reason` indica cuál | Pida un permiso nuevo |
| `503 provider_unavailable` al leer un permiso | El proveedor falló un momento, o se atascó | Vuelva a intentarlo tras `Retry-After` |
| El `subscriber` no arranca: `EVENT_SIGNATURE_CHECK is off in a deployed environment` | Un despliegue de producción con la comprobación de firmas desactivada | Fije `EVENT_SIGNATURE_CHECK` y `EVENT_TRUSTED_KEYS_FILE`, o `EVENT_SIGNATURE_CHECK_OFF_ACCEPTED=true` |
| `404` al crear un permiso | La variante no existe; `audio` solo existe en la orden `issue_read_grant` | Liste las variantes con `include=renditions` |
| `404` en un permiso que funcionaba | Se borró su archivo, o la retención borró el permiso | Pida uno nuevo, si el archivo existe |
| `422 library_setting_missing` | Una biblioteca de Bunny Stream sin `cdn_hostname` | Fíjelo |
| La dirección de la redirección responde `403` en Bunny | La pull zone exige autenticación por token y la biblioteca no tiene `token_key`, o tiene otro distinto | Fije el `token_key` de la zona |
| Las lecturas de Bunny Storage pasan por el servicio | Falta `pull_zone_url` o `token_key` | Fije ambos para redirigir a la pull zone |
| Un reproductor se detiene tras unos minutos | La dirección firmada caducó tras `READ_URL_SECONDS` y al permiso no le quedan usos | Conceda más usos, o ningún límite |
| La dirección del permiso apunta a `localhost` | `PUBLIC_BASE_URL` es una dirección local | Fíjela con la dirección pública |

## Adjuntos

| Síntoma | Causa | Qué hacer |
|---|---|---|
| `412 precondition_failed` | El adjunto existe (`If-None-Match: *`) o ha cambiado (`If-Match`) | Vuelva a leerlo y decida |
| `422 attachment_kind_not_supported` | Bunny Stream solo guarda subtítulos | Use `caption`, u otra biblioteca |
| `422 attachment_too_large` | Más de 5 MiB una vez decodificado | Redúzcalo |
| Llega el contenido en lugar de la ficha | La petición no pidió `application/json`; curl envía `*/*` | Envíe `Accept: application/json` |
| Sin `ETag` en un subtítulo de Bunny Stream | Lo adoptó una sincronización; su huella es desconocida | Vuelva a escribirlo para obtener una |

## Sincronizaciones

| Síntoma | Causa | Qué hacer |
|---|---|---|
| La tarea se queda en `queued` | No hay ningún `worker` en marcha, u otra sincronización empieza antes | Compruebe el `worker` |
| La tarea termina en `failed` | Una página falló en todos sus intentos | Consulte el registro de llamadas a los proveedores; vuelva a pedirla |
| No se adoptan los archivos borrados | Aún se conservan sus marcas de borrado | Espere `RETENTION_DELETED_RECORD_DAYS`, o súbalos a través del servicio |

## Avisos de los proveedores

| Síntoma | Causa | Qué hacer |
|---|---|---|
| Los avisos responden `401 invalid_signature` | No hay `webhook_secret`, Bunny tiene otro distinto, llega otra cabecera, o un proxy cambió el cuerpo | Véase [Recibir avisos de los proveedores](page:guides/receive-provider-notices) |
| Los avisos responden `404` | La dirección no termina en el id de una biblioteca de vídeos de Bunny Stream registrada | Use `/v1/providers/bunny-stream/webhooks/<id de la biblioteca>`, o vuelva a fijarla con `PUT /v1/providers/bunny-stream/video-libraries/{id}/webhook` |
| Los avisos llegan pero nada cambia | El vídeo no es un archivo que el servicio conozca, o el archivo se borró | Una sincronización adopta los vídeos desconocidos |

## Mensajes

| Síntoma | Causa | Qué hacer |
|---|---|---|
| No llega ningún evento | `EVENTS_ENABLED=false`, el `publisher` no está en marcha, o su cola está vinculada a otras claves | Fije `EVENTS_ENABLED=true` en la API, el `worker` y el `subscriber`; arranque el `publisher`; vincule las claves exactas, como `file-manager.file_available` |
| Los eventos esperan en `resilientmq.outbox_events` | El `publisher` no llega a RabbitMQ | Compruebe `RABBITMQ_URL`, el usuario y sus permisos |
| Una orden no recibe respuesta | El `subscriber` no está en marcha; la orden se ignoró o se rechazó (véase su registro); o `EVENTS_ENABLED=false` | Arranque el `subscriber`; corrija la orden; active los eventos |
| `Ignored the order … : <problem>` | La orden no sigue su esquema | Corrija el campo indicado |
| `Rejected the message … it is not signed` | `EVENT_SIGNATURE_CHECK=require` y la orden no está firmada | Fírmela, o compruebe con `verify` mientras los solicitantes empiezan a firmar |
| `… signed by an unknown key (<fingerprint>)` | La clave del solicitante no está en `EVENT_TRUSTED_KEYS_FILE` | Añada su entrada y reinicie el `subscriber` |
| `… <name> may not sign <type>` | Los `types` de la clave no incluyen la orden | Añada el tipo a su entrada |
| `… its signature by <name> does not hold` | El cuerpo o las propiedades cambiaron después de firmar, o la clave es incorrecta | Firme la forma canónica de `message_id`, `payload` y `type` |
| `… a sealed field could not be opened` | Se selló con una clave que este servicio no tiene | Entregue al solicitante la clave pública actual de `file-manager` |
| `grant.url` llega en claro | El `EVENT_RECIPIENT_KEYS_FILE` del `worker` no tiene ninguna entrada para el `requester` | Añada la clave pública del solicitante, con su espacio de nombres, y reinicie el `worker` |
| Un solicitante no puede abrir `grant.url` | La entrada contiene una clave antigua o incorrecta | Sustitúyala por la clave pública actual del solicitante |
| Órdenes en `ORDER_DEAD_LETTER_QUEUE` (`file-manager.orders.dead` por defecto) | La base de datos no respondía mientras se guardaban | Corrija la base de datos y después devuélvalas a la cola |
| Una orden respondida con `retries_exhausted` | Su trabajo falló en todos sus intentos, normalmente por un proveedor caído | Corrija la causa y envíe una orden nueva |
| `The event <type> takes <n> bytes, over EVENT_MAX_BYTES` | Un evento mayor que el límite, como un archivo con metadatos muy grandes | Suba `EVENT_MAX_BYTES`, o mantenga pequeños los metadatos |
