---
title: Arquitectura
summary: Los procesos del servicio y lo que carga cada uno, los módulos del código, el núcleo de proveedores y sus módulos, los flujos de una subida, una lectura y una orden, la bandeja de salida y la cola, y los controles de seguridad.
order: 10
---

# Arquitectura

El servicio gestor de archivos está escrito en TypeScript con NestJS sobre Fastify, con Prisma sobre PostgreSQL y la biblioteca de mensajería `@resilientmq` sobre RabbitMQ. Guarda un registro de cada archivo que está en un proveedor de almacenamiento y se comunica con cada proveedor a través de un módulo sobre un núcleo común.

## Procesos

El servicio es una imagen que se ejecuta como cuatro procesos, más una imagen de migración que prepara la base de datos. Cada proceso carga solo los módulos que usa y valida solo las variables que lee.

![Los procesos del servicio, el proveedor, la base de datos, el broker de mensajes y con qué se comunica cada uno](./architecture-processes.svg)

| Proceso | Punto de entrada | Qué hace | Se comunica con |
|---|---|---|---|
| `api` | `dist/main.api.js` | La API HTTP v1: bibliotecas, archivos, carpetas, adjuntos, permisos, subidas a través del servicio, avisos de los proveedores, tareas, cola, métricas, estado de salud. Nunca ejecuta trabajo en segundo plano | La base de datos; los proveedores |
| `worker` | `dist/main.worker.js` | Ejecuta los trabajos de la cola: avisos, comprobaciones de subidas, sincronizaciones, lotes, órdenes, retención. Pueden ejecutarse varias réplicas a la vez; cada trabajo lo toma una sola | La base de datos; los proveedores |
| `publisher` | `dist/main.publisher.js` | Envía los eventos de la bandeja de salida al broker de mensajes | La base de datos; el broker de mensajes |
| `subscriber` | `dist/main.subscriber.js` | Toma las órdenes del broker de mensajes, las valida, las guarda a través de la bandeja de entrada y pone en cola un trabajo por orden. No llama a ningún proveedor | El broker de mensajes; la base de datos |

La misma imagen contiene además `keys` (`dist/main.keys.js`), un comando que crea claves de servicio o las claves de los mensajes, las imprime y termina.

Cada punto de entrada indica su entorno de ejecución en `RUNTIME_NAME` antes de cargar el árbol de módulos, configura el registro y solo entonces importa `app.module.ts`, que lee ese nombre para decidir qué módulos cargar; el validador del entorno lo lee para decidir qué variables exigir.

| Entorno de ejecución | Módulos cargados | Grupos de variables validados |
|---|---|---|
| `api` | `ApiModule` (el dominio, `auth`, los límites de peticiones, los controladores), más las extensiones de `EXTENSION_MODULES` | Servicio, base de datos, API, acceso, secretos, proveedores, eventos, seguridad de los mensajes |
| `worker` | `WorkerModule` (el dominio, la cola, los ejecutores) | Servicio, base de datos, API, secretos, proveedores, eventos, seguridad de los mensajes, `worker` |
| `publisher` | `PublisherModule` (el envío de la bandeja de salida) | Servicio, base de datos, eventos, broker de mensajes |
| `subscriber` | `SubscriberModule` (las órdenes, los eventos, la cola) | Servicio, base de datos, eventos, seguridad de los mensajes, broker de mensajes, `subscriber` |
| `keys` | Ninguno | Ninguno |

## Módulos

| Módulo | Responsabilidad |
|---|---|
| `auth` | La guarda por la que pasan todas las rutas: claves de servicio (Argon2id, que se recargan al cambiar y se recuerdan un minuto) y JWT; ámbitos; las bibliotecas que una identidad puede ver |
| `audit` | Quién hizo qué, y cada rechazo, escritos en lotes en `operations.audit_log` |
| `secrets` | Cifrado AES-256-GCM de las credenciales de los proveedores con una clave maestra externa; referencias a un directorio de secretos montado |
| `providers` | El núcleo de proveedores y los siete módulos; `ProviderRegistry` entrega los módulos activados; `ProviderCallsService` limita, reintenta y registra cada llamada |
| `libraries` | Registro, ajustes, credenciales, peticiones de sincronización; `LibraryResolver` abre una biblioteca para una llamada y descifra sus credenciales solo para esa llamada |
| `files` | Creación con permiso de subida, lecturas, cambios, borrado, actualización, lotes; `FileStateService` aplica lo que dice un proveedor, publica los eventos y deja las marcas de borrado |
| `folders`, `attachments`, `grants`, `uploads`, `webhooks`, `tasks` | Una funcionalidad cada uno |
| `events` | `EventOutbox` escribe los eventos en la transacción del cambio; el `publisher` los envía; `MessageSigner`, `MessageGuard`, `FieldSealer` y `MessageKeys` firman, comprueban, sellan y abren los mensajes |
| `orders` | El `subscriber`: valida `issue_read_grant` y `store_attachment`, los guarda a través de la bandeja de entrada y pone en cola un trabajo por cada uno; `OrderAnswers` escribe la única respuesta de una orden, con un `uuid` derivado de la orden; `OrderIdentity` es la identidad con la que actúa una orden |
| `queue`, `worker` | La cola de trabajos de PostgreSQL (`ProcessQueueService`, `BaseWorker`, `RoutedWorker`) y los ejecutores de cada tipo de trabajo; los ejecutores de las órdenes están en `grants` y `attachments` |
| `operations` | Cola, métricas y estado de salud |
| `extensions` | Módulos de la API añadidos por configuración, sin tocar el núcleo |

## El núcleo de proveedores

![Las clases base del núcleo de proveedores y los siete módulos](./architecture-provider-core.svg)

`StorageProvider` es la base de todos los módulos. Declara el nombre, el título, las capacidades, las credenciales y el esquema de ajustes, y las operaciones; lo que un módulo no implementa queda en manos de valores predeterminados que responden `501` con la capacidad que falta, salvo `signedReadUrl`, cuyo valor predeterminado hace que el servicio transmita el contenido, y `renditions`, cuyo valor predeterminado es solo el original.

`ObjectStoreProvider` convierte cinco primitivas sobre claves (`putObject`, `getObject`, `headObject`, `deleteObject`, `listKeys`) en archivos, adjuntos, borrado y listado, con una misma disposición en todas partes bajo el prefijo opcional de la biblioteca:

| Clave | Contiene |
|---|---|
| `files/<uuid>/content` | El contenido de un archivo creado por el servicio |
| `files/<uuid>/attachments/<kind>/<key>` | Sus adjuntos |
| `.file-manager/attachments/<fingerprint>/<kind>/<key>` | Los adjuntos de un archivo adoptado del almacén |

Seis módulos extienden `ObjectStoreProvider`: `local`, `s3`, `gcs`, `azure-blob`, `webdav`, `bunny-storage`. `bunny-stream` extiende `StorageProvider` directamente, porque una biblioteca de vídeos no es un almacén de claves. `ProviderCallsService` envuelve cada llamada: como máximo `PROVIDER_MAX_CONCURRENCY` a la vez por módulo y por proceso, reintentos de los fallos pasajeros con esperas crecientes hasta `PROVIDER_MAX_ATTEMPTS`, un límite de tiempo en las llamadas HTTP y una fila por intento en `operations.webservice_log`, escrita en lotes.

## Subir un archivo

![La secuencia de una subida: el cliente, la API, la base de datos, el proveedor y el worker](./architecture-upload.svg)

La creación, la subida pendiente, el primer trabajo `UPLOAD_VERIFICATION` y `file_created` se escriben en una sola transacción, después de que el proveedor haya reservado el archivo y firmado el permiso. Cuando el módulo no puede firmar, el permiso es el `PUT /v1/uploads/{token}` del servicio, cuyo token se guarda como SHA-256; la API reenvía el cuerpo al proveedor como un flujo, a través de un contador que lo detiene en `PROXY_UPLOAD_MAX_BYTES`, y después lee el estado y pasa el archivo a disponible.

## Leer con un permiso

![La secuencia de una lectura con un permiso: redirección cuando el módulo puede firmar y transmisión en otro caso](./architecture-grant.svg)

El uso se cuenta con un único `UPDATE` condicional que comprueba la revocación, la caducidad y los usos restantes, de modo que dos lectores que compiten por el último uso no pueden ganar ambos. El motivo de un rechazo se lee después, de la misma fila.

## Órdenes

![La secuencia de una orden, desde el servicio que la envía hasta su respuesta](./architecture-orders.svg)

El `subscriber` guarda cada orden a través de la bandeja de entrada de la biblioteca de mensajería, con su `message_id` como clave, así que una entrega repetida no hace nada dos veces. Cada orden se convierte en un trabajo, sin duplicados gracias al `uuid` de la orden, con prioridad 50 para que vaya antes que el resto del trabajo. La respuesta se escribe con un `uuid` derivado del `uuid` de la orden (un uuid de versión 5, basado en un nombre), así que la bandeja de salida rechaza una segunda respuesta y un trabajo que se vuelve a ejecutar encuentra la primera y se detiene. Un `store_attachment` cuyo único fallo está en su adjunto lo responde el propio `subscriber`.

La comprobación de `store_attachment` y su escritura son una sola: `AttachmentReplacePolicy` convierte `replace` en las condiciones `If-None-Match: *` o `If-Match: <sha256>` de la API, y una escritura rechazada por su condición hace que el ejecutor vuelva a comprobar, hasta tres veces.

## Eventos

Cada cambio escribe su evento en `resilientmq.outbox_events` dentro de su propia transacción. El `publisher` reclama las filas pendientes con una reserva y un token de exclusión (fencing token), las envía al exchange de tipo topic con la clave de enrutamiento `<EVENT_NAMESPACE>.<name>` y registra las métricas de la biblioteca. Un evento se publica si y solo si su cambio se guardó. Cuando `EVENT_SIGNING_KEY_FILE` está fijada, el proceso que escribe la fila la firma; el `publisher` envía la firma en sus cabeceras.

## Trabajo en segundo plano

La cola es `operations.process_queue`. Un `worker` reclama los trabajos vencidos con `FOR UPDATE SKIP LOCKED` en una expresión de tabla común materializada, ordenados por prioridad y por vencimiento, hasta la parte de `WORKER_CONCURRENCY` de cada tipo. Cada trabajo se mantiene bajo una reserva que el `worker` renueva; una reserva que no se toca durante diez veces `WORKER_POLL_MAX_MS`, al menos cinco minutos, se recupera. Una `dedupe_key` única por tipo rechaza el mismo trabajo dos veces mientras no ha terminado. Un trabajo que falla o pide reintentarse gasta un intento y vuelve tras una espera aleatoria de hasta 2, 4, 8 … segundos, como máximo 15 minutos; el intento que alcanza `WORKER_MAX_ATTEMPTS` lo termina en `FAILED`, y entonces `FileManagerWorker` publica `notification_generated`, cierra su tarea y responde a su orden en la misma transacción. Esperar (`notYet`) no gasta ningún intento, hasta 400 esperas.

## Seguridad

| Amenaza | Control |
|---|---|
| Robo de la base de datos | Credenciales de los proveedores cifradas con una clave que está fuera de ella; tokens de los permisos y de las subidas guardados como SHA-256; claves de servicio como Argon2id |
| Filtración de una dirección de un proveedor | Los permisos de lectura redirigen a direcciones firmadas para unos minutos; ningún evento lleva una; `grant.url` de `read_grant_issued` se sella para su solicitante |
| Falsificación de peticiones hacia hosts internos | `source_url` debe ser HTTPS hacia un host público, o uno de una lista de hosts permitidos |
| Avisos falsificados | Firma HMAC por biblioteca, comparada en tiempo constante; el estado se lee del proveedor en cualquier caso |
| Órdenes falsificadas | Firmas Ed25519 comprobadas con claves de confianza, cada una autorizada solo para sus tipos |
| Fuerza bruta | Argon2id, límite de peticiones por identidad y por dirección, rechazos auditados |
| Escalada de privilegios | Ámbitos por acción, bibliotecas por identidad; las bibliotecas desconocidas responden `404` |
| Rutas | Los ajustes y las carpetas se validan; una clave nunca sale del directorio de una biblioteca local |
| Contenedor | Sin root, raíz de solo lectura, sin capacidades, `no-new-privileges`, seccomp `RuntimeDefault`, sin token de cuenta de servicio |

## Qué ocurre cuando falla una parte

| Parte | Efecto |
|---|---|
| Un proveedor | Las llamadas se reintentan; después, `502 provider_error` en la API, o un intento gastado por un trabajo |
| El broker de mensajes | Los eventos esperan en la bandeja de salida; las órdenes esperan en el broker de mensajes |
| La base de datos | `/health/ready` responde `503`; los procesos que arrancan lo intentan cinco veces y se detienen |
| Un `worker` | Sus reservas caducan y otros workers toman sus trabajos |
| La API | Sin estado; responde cualquier réplica |

Una sincronización elimina, al terminar, solo los archivos `available` creados antes de ella que el proveedor no listó. Un archivo `pending` todavía está llegando, así que el hecho de que el proveedor no lo liste no dice nada de él, y se conserva (BR-5).
