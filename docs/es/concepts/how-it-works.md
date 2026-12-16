---
title: Cómo funciona
summary: La vida de un archivo desde su creación hasta su borrado, todos sus estados, los procesos y los trabajos que lo hacen avanzar, los eventos que publica y lo que ocurre ante fallos y reinicios.
order: 10
---

Esta página sigue un archivo desde que se pide hasta que se borra, desde el punto de vista del servicio: los procesos que actúan, los trabajos que ponen en cola, los eventos que publican y lo que ocurre cuando algo falla. [Los archivos y su ciclo de vida](page:concepts/files-and-their-life) profundiza en los estados y los eventos de un archivo; [Tareas y trabajos](page:concepts/tasks-and-jobs), en el trabajo en segundo plano.

## El recorrido de un archivo

```text
client ──(1) POST /v1/libraries/{provider}/{external_id}/files ──► api ──► provider: reserve, sign
       ◄─(2) file (pending) + upload grant ─────── api      file_created, UPLOAD_VERIFICATION queued
client ══(3) content ═════════════════════════════► provider   (or PUT /v1/uploads/{token} ──► api ══► provider)
                                   api ◄─(4) signed notice ── provider   ──► PROVIDER_NOTIFICATION queued
                                worker ──(5) state of the file ──► provider
                                worker ──(6) file available ──► outbox ──► publisher ──► file_available
other system ──(7) GET /v1/content/{token} ──► api ──302──► provider (or 200, streamed)
```

### 1. Creación

Un cliente con `files:write` envía `POST /v1/libraries/{provider}/{external_id}/files` con el nombre y el tipo de medio del archivo y, opcionalmente, su tamaño, carpeta y metadatos. La `api`:

1. abre la biblioteca: lee su fila, elige su módulo de proveedor y descifra sus credenciales, que el proceso conserva `LIBRARY_CACHE_SECONDS` mientras la biblioteca no cambie;
2. en una sola transacción de base de datos, crea la carpeta si es nueva, escribe el archivo como `pending_upload` con su `expires_at`, bajo un marcador de dónde lo guardará el proveedor, y pone en cola un trabajo `UPLOAD_VERIFICATION` que vence en `UPLOAD_VERIFICATION_INTERVAL_MS` (5 segundos), que también elimina la fila si nada la termina;
3. pide al proveedor que *reserve* el archivo: un almacén de objetos calcula la clave `files/<uuid>/content` bajo el prefijo de la biblioteca; Bunny Stream crea un vídeo vacío;
4. prepara el permiso de subida: una dirección firmada del proveedor cuando el módulo tiene `direct_upload`, o una dirección del servicio, `PUT /v1/uploads/{token}`, cuando no la tiene;
5. en una sola transacción de base de datos, escribe dónde guarda el proveedor el archivo, escribe la subida pendiente, elimina cualquier marca de borrado antigua de la misma referencia del proveedor y escribe `file_created` en la bandeja de salida; si el proveedor falló, elimina en su lugar lo que reservó y la fila;
6. responde `201` con el archivo y el permiso de subida.

Si en su lugar se indica `source_url`, se pide al proveedor que descargue por sí mismo el contenido desde esa dirección, y la respuesta no lleva permiso de subida. Solo Bunny Stream puede hacerlo.

### 2. El contenido

El cliente envía el contenido como indica el permiso, antes de que caduque:

| Permiso | Adónde va el contenido | Quién se entera de que ha llegado |
|---|---|---|
| `put` a una dirección firmada de S3, Google Cloud Storage o Azure | Directamente al almacén | El trabajo `UPLOAD_VERIFICATION` |
| `tus` a Bunny Stream | Directamente a Bunny, reanudable tras un corte | Un aviso firmado de Bunny, o el trabajo `UPLOAD_VERIFICATION` |
| `put` a `/v1/uploads/{token}` del servicio (disco local, WebDAV, Bunny Storage) | A través de la `api`, que lo reenvía al proveedor a medida que llega, sin guardarlo nunca | La propia `api`, al final de la subida |

### 3. Disponible

Cuando el contenido está en el proveedor y completo, el archivo pasa a `available`. Quien se entera, la `api` tras una subida a través del servicio o el `worker` tras un aviso o una comprobación, lee del proveedor el estado del archivo, escribe el nuevo estado y escribe `file_available` en la bandeja de salida en una sola transacción. El evento lleva la ficha del archivo, un resumen de sus variantes y sus adjuntos. Un aviso del proveedor es solo un indicio: el estado siempre se lee del proveedor antes de publicar nada.

El trabajo `UPLOAD_VERIFICATION` comprueba el proveedor con esperas aleatorias que crecen desde un máximo de 2 segundos hasta un máximo de 15 minutos. Cuando el contenido ha llegado y el proveedor todavía lo prepara, el archivo pasa a `processing`. Cuando pasa `expires_at` (`UPLOAD_VERIFICATION_MAX_HOURS`, 48 horas) sin el contenido, el trabajo elimina lo que el proveedor reservó, el archivo pasa a `expired` y se publica `file_expired`. Bunny Stream codifica cada vídeo; un vídeo que no consigue codificar deja el archivo en `failed`, publica `file_failed`, y nada vuelve a intentarlo.

### 4. Lectura

Un cliente con `grants:create` pide un permiso de lectura del archivo, o un servicio envía la orden `issue_read_grant`. Cada uso de la dirección del permiso llega a la `api`, que cuenta el uso en una sola sentencia que también comprueba la caducidad, la revocación y los usos restantes, y después:

- redirige (`302`) a una dirección que el proveedor ha firmado para `READ_URL_SECONDS` (cinco minutos por defecto), cuando el módulo puede firmar;
- o transmite el contenido desde el proveedor, cuando no puede.

### 5. Cambios

`PATCH /v1/files/{uuid}` cambia el nombre, la carpeta o los metadatos, y publica `file_updated` solo con los campos que han cambiado; no se publica nada cuando nada ha cambiado. Los adjuntos se escriben y se eliminan con sus propias rutas y publican `attachment_stored` y `attachment_removed`.

### 6. Borrado

`DELETE /v1/files/{uuid}` borra el contenido y los adjuntos en el proveedor y después, en una sola transacción, borra el registro con sus adjuntos, subidas y permisos, deja una *marca de borrado* para que un aviso tardío o una sincronización no traigan de vuelta el archivo, y publica `file_deleted`.

## Estados

| Estado | Significado |
|---|---|
| `pending_upload` | El registro existe; el contenido no ha llegado al proveedor; se espera hasta `expires_at` |
| `processing` | El contenido ha llegado y el proveedor lo está preparando |
| `available` | El contenido está en el proveedor y se puede leer |
| `failed` | El proveedor rechazó el contenido o desistió de prepararlo; `failure_reason` indica cuál |
| `expired` | El contenido no llegó antes de `expires_at` |

Un archivo no tiene un estado «borrado»: un archivo borrado no tiene registro, solo su marca. Un archivo `pending_upload` cuyo contenido nunca llega pasa a `expired`; su registro se queda, para que quien lo creó pueda saber qué ocurrió.

## Los procesos y lo que hacen

| Proceso | Papel en la vida de un archivo |
|---|---|
| `api` | Crea archivos, firma permisos de subida, recibe las subidas a través del servicio y los avisos de los proveedores, atiende las lecturas y los permisos, y escribe los cambios y los borrados. Nunca ejecuta trabajo en segundo plano |
| `worker` | Ejecuta los trabajos: comprobaciones de subidas, avisos, sincronizaciones, lotes grandes, las órdenes tomadas del bus y la retención. Es el único proceso, además de la `api`, que llama a los proveedores |
| `publisher` | Lee la bandeja de salida y envía cada evento a RabbitMQ. No sabe nada de los proveedores |
| `subscriber` | Lee las órdenes de RabbitMQ, las valida, las guarda a través de la bandeja de entrada y pone en cola un trabajo por cada una. No llama a ningún proveedor |

## Trabajos

| Trabajo | Lo pone en cola | Qué hace |
|---|---|---|
| `UPLOAD_VERIFICATION` | Cada creación de un archivo | Lee el estado del archivo en el proveedor hasta que llega el contenido, se borra el archivo o pasan `UPLOAD_VERIFICATION_MAX_HOURS` |
| `PROVIDER_NOTIFICATION` | Un aviso firmado de un proveedor | Lee el estado del archivo que nombra el aviso y lo aplica |
| `LIBRARY_SYNC` | `POST /v1/libraries/{provider}/{external_id}/sync` | Inicia una sincronización y pone en cola su primera página |
| `LIBRARY_SYNC_PAGE` | `LIBRARY_SYNC`, y cada página para la siguiente | Adopta, actualiza y, al final, elimina archivos, una página del proveedor cada vez |
| `BATCH_UPDATE`, `BATCH_DELETE` | Un lote de más de 100 archivos | Cambia o borra los archivos en bloques de 100 y va moviendo los contadores de la tarea |
| `ISSUE_READ_GRANT` | La orden `issue_read_grant` | Emite el permiso y publica la respuesta |
| `REVOKE_READ_GRANT` | La orden `revoke_read_grant` | Revoca los permisos del solicitante que nombra y publica la respuesta |
| `PROVIDER_ORPHAN_CLEANUP` | Un proveedor reservó un archivo nuevo | Elimina lo reservado si el archivo no se termina en diez minutos; se cancela cuando se termina |
| `PROVIDER_OBJECT_DELETION` | Se borró un archivo | Elimina su contenido en el proveedor cuando la llamada no pudo; se cancela cuando pudo |
| `STORE_ATTACHMENT` | La orden `store_attachment` | Guarda el adjunto según indica `replace` y publica la respuesta |
| `RETENTION_CLEANUP` | El `worker`, una vez cada `RETENTION_INTERVAL_MS` | Borra un tipo de registro antiguo |

El mismo trabajo, como la comprobación de un archivo o el aviso de un vídeo, nunca se pone en cola dos veces mientras haya uno sin terminar. [Tareas y trabajos](page:concepts/tasks-and-jobs) indica la concurrencia, las prioridades y los reintentos.

## Eventos

| Evento | Cuándo |
|---|---|
| `library_registered`, `library_updated`, `library_removed` | Una biblioteca se registra, se renombra o se elimina |
| `file_created` | Un archivo existe; su contenido no ha llegado |
| `file_available` | Su contenido está en el proveedor y se puede leer |
| `file_updated` | Cambió su nombre, carpeta, metadatos, tamaño o duración; solo lo que cambió |
| `file_deleted` | Se borró, a través de la API o porque el proveedor ya no lo tiene |
| `attachment_stored`, `attachment_removed` | Un adjunto se guardó o se sustituyó, o se eliminó |
| `library_synchronised` | Terminó una sincronización |
| `read_grant_issued`, `read_grant_refused`, `attachment_refused` | Las respuestas a las órdenes; `attachment_stored` también responde a `store_attachment` |
| `notification_generated` | Un trabajo en segundo plano terminó en `FAILED` |

Cada evento se escribe en la bandeja de salida en la misma transacción que su cambio, así que un evento existe si y solo si su cambio se guardó. Con `EVENTS_ENABLED=false` no se escribe nada y el servicio funciona solo a través de su API.

## Fallos y reinicios

| Qué falla | Qué ocurre |
|---|---|
| Una llamada a un proveedor falla con un error pasajero (tiempo de espera agotado, conexión rechazada, `408`, `425`, `429`, `5xx`) | La llamada se repite hasta `PROVIDER_MAX_ATTEMPTS` veces (4) con esperas crecientes; una escritura de contenido nunca se repite. Si fallan todos los intentos, la API responde `503 provider_unavailable` con `Retry-After` y un trabajo gasta un intento |
| Un proveedor rechaza una llamada de forma definitiva (otro `4xx`) | La API responde `502 provider_error` de inmediato; un trabajo gasta un intento |
| El contenido nunca llega | El archivo pasa a `expired` tras `UPLOAD_VERIFICATION_MAX_HOURS`, y se publica `file_expired` |
| Una transferencia de contenido se atasca | Se aborta tras `PROVIDER_IDLE_TIMEOUT_MS` sin ningún byte; las llamadas a los proveedores de un trabajo se detienen tras `JOB_MAX_RUNTIME_MS` |
| Un aviso del proveedor es falso o está repetido | Uno falso responde `401 invalid_signature` y queda auditado; uno repetido encuentra su trabajo ya en cola y no añade nada. En ambos casos, el estado se lee del proveedor antes de publicar nada |
| Un trabajo agota sus intentos | Termina en `FAILED`, se publica `notification_generated` en la misma transacción, su tarea se cierra como `failed` y una orden recibe su respuesta con `retries_exhausted` |
| Un `worker` muere | Sus trabajos quedan reservados hasta que caduca su reserva, cinco minutos después de la última renovación; entonces los toma otro `worker`, y la ejecución perdida cuenta como intento, así que un trabajo que tumba una y otra vez a su `worker` falla al llegar a `WORKER_MAX_ATTEMPTS`. Un resultado tardío del `worker` muerto se descarta: solo puede escribirlo quien tiene la reserva |
| Un trabajo no deja de esperar | Cada espera cuenta desde la primera; tras seis horas esperando el trabajo falla y dice qué esperaba |
| Se detiene un `worker` | Da diez segundos a los trabajos en curso para terminar y devuelve el resto a la cola |
| El bus de mensajes no está disponible | Los eventos esperan en la bandeja de salida; las órdenes esperan en el broker de mensajes. No se pierde nada |
| La API se reinicia | Los archivos, las subidas y los permisos están en la base de datos. Una subida a través del servicio que se cortó debe volver a enviarse a la misma dirección mientras no haya caducado |
| La base de datos no es accesible al arrancar | Cada proceso lo intenta cinco veces, esperando 0.5, 1, 2 y 4 segundos, y después se detiene |

## Qué guarda el servicio

El servicio guarda el registro de cada archivo, nunca su contenido. El contenido de los adjuntos también está en el proveedor; el servicio solo guarda sus fichas y sus huellas. Los tokens de las subidas y de los permisos se guardan como huellas SHA-256, las credenciales de los proveedores cifradas o como referencias, y las claves de servicio como huellas Argon2id. [Operación](page:guides/operations) indica qué se borra y cuándo.
