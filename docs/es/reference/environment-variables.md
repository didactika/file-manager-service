---
title: Variables de entorno
summary: Todas las variables de los cuatro procesos, de la migración, del comando de claves y del archivo de Compose, con su valor predeterminado, los procesos que la leen, los valores que acepta y cuándo cambiarla.
order: 10
---

El servicio se configura solo mediante variables de entorno. Esta página las enumera todas.

Cómo leer las tablas:

- **Lo leen** nombra los procesos que usan la variable: `api`, `worker`, `publisher`, `subscriber`, `migrate` (la imagen de migración). «Todos» significa los cuatro procesos. Cada proceso valida solo los grupos de variables que necesita y nunca pide una que no usa; cuando un proceso valida un grupo pero solo usa una parte, las notas lo indican.
- **Valor predeterminado** es el valor que se usa cuando la variable no está fijada. Un valor vacío cuenta como no fijado. «Ninguno» significa que no hay valor predeterminado; «obligatoria» significa que el proceso no arranca sin ella.
- Cada proceso comprueba sus variables al arrancar. Con un valor ausente o incorrecto se detiene en el acto y enumera todos los problemas: `The <runtime> environment is not usable:`.
- Las listas se escriben como valores separados por comas; los espacios a su alrededor no cuentan.
- Los valores de sí o no se escriben `true` o `false`; cualquier otro texto se rechaza.

El comando `keys` (`dist/main.keys.js`) no lee ninguna variable: lo toma todo de sus opciones.

En la instalación con Compose, todos los procesos leen `file-manager.env`, salvo `EVENTS_ENABLED`, que el archivo de Compose fija desde el shell. En Kubernetes llegan del config map `file-manager-config` y del secreto `file-manager-env`.

## Servicio

| Variable | Valor predeterminado | Lo leen | Valores | Qué hace |
|---|---|---|---|---|
| `SERVICE_NAME` | `file-manager-service` | Todos | Texto | El nombre del servicio. En esta versión no cambia ningún comportamiento |
| `SERVICE_ENVIRONMENT` | `production` | Todos | `development`, `test`, `production` | El tipo de entorno. Fija el nivel de registro por defecto y, fuera de `production`, los procesos leen además un archivo `.env` de su directorio de trabajo. La imagen fija `production`; déjelo así en cualquier despliegue |
| `SERVICE_LOG_LEVEL` | `INFO` en producción, `DEBUG` en el resto | Todos | `ERROR`, `WARN`, `INFO`, `DEBUG`, `VERBOSE`, `NONE` | Cuánto escribe cada proceso en su registro. Súbalo a `DEBUG` para ver por qué se omitieron trabajos; `NONE` silencia el registro |

Cada proceso fija `RUNTIME_NAME` por sí mismo al arrancar, a `api`, `worker`, `publisher` o `subscriber`, y según ella carga sus módulos y valida sus variables; no la fije. La imagen fija `NODE_ENV=production`. `NODE_EXTRA_CA_CERTS`, una variable del propio Node.js, añade una autoridad de certificación, que necesita un broker de mensajes con un certificado privado.

## Base de datos

| Variable | Valor predeterminado | Lo leen | Valores | Qué hace |
|---|---|---|---|---|
| `DATABASE_URL` | Se construye a partir de las variables `DB_*` | Todos, `migrate` | Una dirección que empieza por `postgres://` o `postgresql://` | La base de datos PostgreSQL del servicio. Fíjela, o fije las variables `DB_*` que siguen |
| `DB_HOST` | `localhost` | Todos, `migrate` | Nombre de host | Host de la base de datos; solo se usa cuando `DATABASE_URL` no está fijada |
| `DB_PORT` | `5432` | Todos, `migrate` | Puerto | Puerto de la base de datos; solo se usa cuando `DATABASE_URL` no está fijada |
| `DB_NAME` | `file_manager` | Todos, `migrate` | Texto | Nombre de la base de datos; solo se usa cuando `DATABASE_URL` no está fijada |
| `DB_USERNAME` | `postgres` | Todos, `migrate` | Texto | Usuario; solo se usa cuando `DATABASE_URL` no está fijada |
| `DB_PASSWORD` | `postgres` | Todos, `migrate` | Texto | Contraseña; solo se usa cuando `DATABASE_URL` no está fijada. Cámbiela siempre |
| `DB_CONNECTION_LIMIT` | `10` | Todos, `migrate` | Número entero, al menos 1 | El número máximo de conexiones del grupo de cada proceso. Se toma de esta variable, si no de `connection_limit` en `DATABASE_URL` y, si no, es 10. Súbalo para un `worker` con un `WORKER_CONCURRENCY` alto. También se escribe en la dirección compuesta, que usa la migración |
| `DB_POOL_TIMEOUT` | `20` | Todos, `migrate` | Segundos, al menos 0 | Cuánto espera una consulta a una conexión libre del grupo; `0` espera sin límite. Se toma de esta variable, si no de `pool_timeout` en `DATABASE_URL` y, si no, es 20. También se escribe en la dirección compuesta |
| `DB_PGBOUNCER` | Sin fijar | Todos, `migrate` | `true` | Añade `pgbouncer=true` a la dirección compuesta. Fíjela cuando `DB_HOST` sea un PgBouncer en modo transacción. Solo se escribe en la dirección cuando `DATABASE_URL` no está fijada. Cada conexión se abre con `jit=off` salvo detrás de un PgBouncer (esta variable, o `pgbouncer=true` en `DATABASE_URL`), que rechaza esa opción de arranque: allí, desactive JIT para el rol (`ALTER ROLE ... SET jit = off`) |
| `DB_TRANSACTION_MAX_WAIT_MS` | `30000` | Todos | Número entero, al menos 1 | Espera máxima, en milisegundos, para iniciar una transacción de base de datos |
| `DB_TRANSACTION_TIMEOUT_MS` | `300000` | Todos | Número entero, al menos 1 | Duración máxima, en milisegundos, de una transacción de base de datos |

La imagen de migración compone la misma dirección y, cuando existe un archivo `.env` en su directorio de trabajo, lo lee primero.

## API

| Variable | Valor predeterminado | Lo leen | Valores | Qué hace |
|---|---|---|---|---|
| `PUBLIC_BASE_URL` | Obligatoria | `api`, `worker` | Una dirección `http://` o `https://` | La dirección por la que los clientes llegan a la API. Con ella se construyen la dirección de cada permiso de lectura (`<PUBLIC_BASE_URL>/v1/content/<token>`), la de cada subida a través del servicio (`<PUBLIC_BASE_URL>/v1/uploads/<token>`) y el `type` de cada error. Se quita la barra final. El `worker` la usa para los permisos que emite por orden |
| `APP_PORT` | `3000` | `api` | De 1 a 65535 | Puerto en el que escucha la API. La comprobación de salud de la imagen llama a este puerto |
| `CORS_ORIGINS` | Vacío | `api` | Orígenes separados por comas | Orígenes web cuyas páginas pueden llamar a la API desde un navegador. Vacío mantiene desactivado ese acceso |
| `RATE_LIMIT_PER_MINUTE` | `600` | `api` | Número entero, al menos 1 | Peticiones por minuto permitidas a una identidad, y autenticaciones fallidas y peticiones a las rutas sin credencial desde una dirección (no cuentan las rutas de salud ni una ruta pública que una extensión marque con `OutsideRateLimit`). Por encima, la API responde `429 rate_limited` |
| `WEBHOOK_RATE_LIMIT_PER_MINUTE` | `60` | `api` | Número entero, al menos 1 | Avisos por minuto que una dirección puede enviar sobre una biblioteca, contados en cada proceso; por encima, el aviso responde `429` antes de comprobar su firma |
| `GRANT_STREAM_CHECK_SECONDS` | `30` | `api` | De 1 a 3600 | Cada cuánto un contenido servido bajo un permiso de lectura vuelve a comprobar el permiso; un permiso revocado corta la transmisión en la siguiente comprobación |
| `BODY_LIMIT_BYTES` | `16777216` | `api` | Número entero, al menos 1024 | Cuerpo JSON máximo, 16 MiB por defecto. Limita los adjuntos enviados en JSON; el contenido subido a través del servicio tiene su propio límite, `PROXY_UPLOAD_MAX_BYTES` |
| `TRUST_PROXY` | `false` | `api` | `true`, `false` | Leer la dirección del cliente de `X-Forwarded-For`. Fíjela a `true` solo cuando la API esté detrás de un proxy que usted controle; si no, quien llama podría falsificar su dirección. El ejemplo de Kubernetes fija `true` |
| `EXTENSION_MODULES` | Vacío | `api` | Nombres separados por comas | Módulos de extensión que se cargan de `src/modules/extensions/<name>/`. El servicio no incluye ninguno; un nombre que no está en la imagen detiene la API al arrancar |
| `CONTRACTS_DIR` | `docs/api` | `api` | Un directorio | De dónde se leen `openapi.yaml` y `asyncapi.yaml` para servirlos en `/v1/openapi.*` y `/v1/asyncapi.*`. La imagen los lleva en el lugar por defecto |

El `worker` también valida este grupo, así que `PUBLIC_BASE_URL` es obligatoria en él; no usa ninguna otra variable del grupo.

## Acceso

| Variable | Valor predeterminado | Lo leen | Valores | Qué hace |
|---|---|---|---|---|
| `AUTH_KEYS_FILE` | Ninguno | `api` | Una ruta | El archivo de claves de servicio, que se vuelve a leer cuando cambia. Fije esta variable, `AUTH_JWT_ISSUER` o ambas |
| `AUTH_KEYS_RELOAD_SECONDS` | `30` | `api` | Número entero, al menos 1 | Cada cuánto, como máximo, se comprueba si el archivo de claves ha cambiado |
| `AUTH_JWT_ISSUER` | Ninguno | `api` | Texto | El emisor cuyos tokens se aceptan, tal como figura en su `iss`. Sin ella, no se aceptan tokens |
| `AUTH_JWT_AUDIENCE` | Ninguno | `api` | Texto | El `aud` que deben llevar los tokens. Obligatoria con `AUTH_JWT_ISSUER` |
| `AUTH_JWT_JWKS_URL` | Ninguno | `api` | Una dirección `http://` o `https://` | Dónde publica el emisor sus claves públicas. Esta variable o `AUTH_JWT_PUBLIC_KEY_FILE` es obligatoria con `AUTH_JWT_ISSUER` |
| `AUTH_JWT_PUBLIC_KEY_FILE` | Ninguno | `api` | Una ruta | Un archivo con un documento JWKS o una clave pública PEM, en lugar de la dirección JWKS |
| `AUTH_JWT_ALGORITHMS` | `RS256,PS256,ES256,EdDSA` | `api` | Nombres de algoritmos separados por comas | Los algoritmos de firma aceptados. Con un archivo PEM, el primero lee la clave |
| `AUTH_JWT_SCOPE_CLAIM` | `scope` | `api` | Texto | El claim que contiene los ámbitos, como texto separado por espacios o como lista |
| `AUTH_JWT_LIBRARIES_CLAIM` | `libraries` | `api` | Texto | El claim que contiene las bibliotecas, como lista o `"*"`. Un token sin él no ve ninguna biblioteca |

## Secretos de los proveedores

| Variable | Valor predeterminado | Lo leen | Valores | Qué hace |
|---|---|---|---|---|
| `SECRET_MASTER_KEY_FILE` | Obligatoria | `api`, `worker` | Una ruta | Un archivo de 32 bytes aleatorios en base64 que cifra las credenciales escritas como valores. Se lee al arrancar; un archivo que no contiene 32 bytes detiene el proceso. Guarde una copia: sin ella, esas credenciales se pierden |
| `SECRETS_DIR` | Ninguno | `api`, `worker` | Una ruta | Un directorio de archivos montados por la plataforma, para las credenciales escritas como `secret:<name>`. Sin él, esas credenciales responden `422 secret_store_not_configured` |

## Proveedores

| Variable | Valor predeterminado | Lo leen | Valores | Qué hace |
|---|---|---|---|---|
| `PROVIDERS` | `local,s3,gcs,azure-blob,webdav,bunny-stream,bunny-storage` | `api`, `worker` | Nombres de módulos separados por comas, al menos uno | Los módulos de proveedor activados. Una biblioteca de un módulo que no figura responde `422 provider_not_available`. Active solo lo que use |
| `PROVIDER_MAX_CONCURRENCY` | `8` | `api`, `worker` | De 1 a 256 | Llamadas simultáneas a un módulo de proveedor, en cada proceso. Bájelo cuando un proveedor responda `429` |
| `PROVIDER_TIMEOUT_MS` | `30000` | `api`, `worker` | Número entero, al menos 100 | Duración máxima de una llamada de cualquier módulo de proveedor sobre algo (un estado, un listado, un borrado), en milisegundos; el intento se abandona entonces aunque la biblioteca cliente del proveedor no lo atienda |
| `PROVIDER_IDLE_TIMEOUT_MS` | `120000` | `api`, `worker` | Número entero, al menos 1000 | Una transferencia de contenido de cualquier módulo de proveedor, que puede durar horas con razón, se aborta cuando no se mueve ningún byte en ningún sentido durante este tiempo, mientras envía y mientras se lee su respuesta |
| `PROVIDER_MAX_ATTEMPTS` | `4` | `api`, `worker` | De 1 a 20 | Intentos totales de una llamada que falla con un error pasajero. Las escrituras de contenido se intentan una vez |
| `LOCAL_STORAGE_ROOT` | `./data` | `api`, `worker` | Una ruta | El directorio de las bibliotecas del módulo local. El valor predeterminado es relativo al directorio de trabajo, que está en el sistema de archivos de solo lectura de la imagen: el archivo de Compose y la base de Kubernetes fijan `/data`. La API y el `worker` deben ver el mismo directorio |
| `UPLOAD_GRANT_SECONDS` | `3600` | `api` | De 60 a 604800 | Vida de un permiso de subida, en segundos |
| `READ_GRANT_MAX_SECONDS` | `86400` | `api`, `worker` | De 60 a 2592000 | Vida máxima de un permiso de lectura, y vida de uno creado sin `expires_in_seconds`, a través de la API o por orden |
| `READ_URL_SECONDS` | `300` | `api` | De 30 a 604800 | Vida de la dirección firmada del proveedor a la que redirige un permiso de lectura |
| `PROXY_UPLOAD_MAX_BYTES` | `5368709120` | `api` | Número entero, al menos 1024 | Contenido máximo subido a través del servicio, 5 GiB por defecto; también se comprueba con `size_bytes` cuando se crea un archivo en una biblioteca sin subidas directas |
| `SOURCE_URL_ALLOWED_HOSTS` | Vacío: cualquier host público | `api` | Nombres de host separados por comas | Los únicos hosts que puede nombrar `source_url`. Vacío permite cualquier host que se resuelva a direcciones públicas |
| `ALLOW_PRIVATE_NETWORKS` | `false` | `api` | `true`, `false` | `true` permite que `source_url` sea HTTP sin cifrar y llegue a direcciones privadas, de loopback y reservadas. Pensada para pruebas; déjela en `false`. El nombre se resuelve al comprobar la dirección y el proveedor la descarga después: un nombre cuya respuesta cambie entre medias solo lo detiene la red del proveedor; donde importe, liste los hosts en `SOURCE_URL_ALLOWED_HOSTS` |
| `UPLOAD_VERIFICATION_MAX_HOURS` | `48` | `api`, `worker` | Número entero, al menos 1 | Cuánto se espera el contenido de un archivo nuevo (`expires_at`, según el reloj de la base de datos); pasado ese plazo el archivo queda `expired`, se elimina lo que el proveedor reservó y se publica `file_expired` |
| `RETENTION_DELETED_RECORD_DAYS` | `30` | `api`, `worker` | Días, al menos 1 | Cuánto dura la marca de un archivo borrado, según el reloj de la base de datos (`expires_at` de la marca). Mientras dura, ni un aviso ni una sincronización traen de vuelta el archivo y el archivo responde `410`; después deja de contar y la retención la borra |
| `RENDITIONS_CACHE_SECONDS` | `300` | `api`, `worker` | De 0 a 604800 | Cuánto se confía en las versiones que un proveedor indicó para un archivo antes de volver a preguntarlas; las listas de archivos nunca preguntan por las que siguen frescas |
| `LIBRARY_CACHE_SECONDS` | `30` | `api`, `worker` | De 0 a 3600 | Cuánto mantiene un proceso abierta una biblioteca, con sus credenciales descifradas, según el último cambio de la biblioteca o de sus credenciales; `0` la abre en cada llamada |

El `worker` valida todas las variables de este grupo, pero solo usa las que necesitan sus trabajos.

## Cuenta de Bunny

| Variable | Valor predeterminado | Lo leen | Valores | Qué hace |
|---|---|---|---|---|
| `BUNNY_ACCOUNT_KEY` | Ninguno | `api` | La clave de la API de la cuenta, o `secret:<name>` de `SECRETS_DIR` | La clave de una cuenta de Bunny. Solo la usan las rutas de Bunny bajo `/v1/providers`, para crear o encontrar bibliotecas de vídeo y zonas de almacenamiento y registrarlas; cada biblioteca sigue trabajando con su propia clave. Sin ella, esas rutas responden `422 bunny_account_not_configured` |
| `BUNNY_ACCOUNT_API_URL` | `https://api.bunny.net` | `api` | Una dirección `http://` o `https://` | La dirección de la API de cuenta de Bunny. Se quita la barra final |

## Eventos

| Variable | Valor predeterminado | Lo leen | Valores | Qué hace |
|---|---|---|---|---|
| `EVENTS_ENABLED` | `true` | `api`, `worker`, `subscriber` | `true`, `false` | Si los eventos se escriben en la bandeja de salida. Con `false`, el servicio funciona solo a través de su API: no se publica ningún evento ni se responde ninguna orden. El `publisher` la valida, pero no la usa |
| `EVENT_NAMESPACE` | `file-manager` | Todos | Letras minúsculas, dígitos, `.`, `_` y `-` | La primera parte de todas las claves de enrutamiento del servicio, y el espacio de nombres de sus filas en las bandejas de salida y de entrada. Las órdenes se toman en `<EVENT_NAMESPACE>.issue_read_grant` y `<EVENT_NAMESPACE>.store_attachment` |
| `EVENT_MAX_BYTES` | `1048576` | `api`, `worker`, `subscriber` | Número entero, al menos 4096 | Evento máximo que se escribe, 1 MiB por defecto. Uno mayor hace fallar el cambio que lo escribe |

## Bus de mensajes

| Variable | Valor predeterminado | Lo leen | Valores | Qué hace |
|---|---|---|---|---|
| `RABBITMQ_URL` | Obligatoria | `publisher`, `subscriber` | Una dirección `amqp://` o `amqps://` con usuario, contraseña, host, puerto y host virtual | El broker de mensajes. `amqps://` usa TLS |
| `EVENT_EXCHANGE` | `events` | `publisher`, `subscriber` | Letras minúsculas, dígitos, `.`, `_` y `-` | El exchange de tipo topic en el que se publican los eventos y del que se toman las órdenes |
| `PUBLISH_INTERVAL_MS` | `2000` | `publisher` | Número entero, al menos 100 | Cada cuánto busca el `publisher` eventos en la bandeja de salida |
| `PUBLISH_BATCH_SIZE` | `100` | `publisher` | De 1 a 10000 | Eventos enviados cada vez |
| `OUTBOX_ORDER_RETRY_MS` | `60000` | `publisher` | 1000 o más | Espera antes de volver a enviar una orden cuyo receptor aún no tiene cola. Un hecho del servicio que nadie escucha no se vuelve a enviar: cuenta como publicado |
| `RESILIENTMQ_METRICS_ENABLED` | `true` | `publisher`, `subscriber` | `true`, `false` | Si la biblioteca de mensajería registra sus métricas en `resilientmq.metric_events`, que lee el bloque `messaging` de `GET /v1/operations/metrics` |

## Seguridad de los mensajes

| Variable | Valor predeterminado | Lo leen | Valores | Qué hace |
|---|---|---|---|---|
| `EVENT_SIGNING_KEY_FILE` | Ninguno | `api`, `worker`, `subscriber` | Una ruta a una clave privada Ed25519 en PEM | Firma cada mensaje que el proceso escribe en la bandeja de salida. Sin ella, los mensajes van sin firmar |
| `EVENT_SIGNATURE_CHECK` | `off` | `subscriber` | `off`, `verify`, `require` | Cómo se comprueban las firmas de las órdenes. `verify` rechaza las firmas incorrectas y acepta las órdenes sin firmar; `require` rechaza todo lo que no firme una clave de confianza autorizada para su tipo. Con un valor distinto de `off`, necesita `EVENT_TRUSTED_KEYS_FILE` |
| `EVENT_TRUSTED_KEYS_FILE` | Ninguno | `subscriber` | Una ruta a `{"keys": [{"name", "public_key", "types"}]}` | Las claves públicas cuyas firmas son de confianza, y los tipos que cada una puede firmar |
| `EVENT_ENCRYPTION_KEY_FILE` | Ninguno | `subscriber` | Una ruta a una o varias claves privadas X25519 en PEM | Abre cualquier campo sellado para este servicio. Se pueden indicar varias claves para una rotación |
| `EVENT_ENCRYPTION_CHECK` | `off` | `subscriber` | `off`, `require` | `require` rechaza una orden cuyos campos que se esperaban sellados llegan en claro; las órdenes de este servicio no esperan ninguno. Necesita `EVENT_ENCRYPTION_KEY_FILE` |
| `EVENT_RECIPIENT_KEYS_FILE` | Ninguno | `worker` | Una ruta a `{"keys": [{"namespace", "public_key"}]}` | Las claves públicas X25519 de los solicitantes, por espacio de nombres. `grant.url` de `read_grant_issued` se sella para el solicitante cuyo espacio de nombres figura en la lista |

La `api`, el `worker` y el `subscriber` validan estas seis variables y cargan al arrancar todos los archivos que indican; un archivo indicado pero que falta o está dañado detiene el proceso. Los archivos solo se leen al arrancar: reinicie tras cambiar uno.

## Subscriber

| Variable | Valor predeterminado | Lo leen | Valores | Qué hace |
|---|---|---|---|---|
| `ORDER_QUEUE` | `file-manager.orders` | `subscriber` | Letras minúsculas, dígitos, `.`, `_` y `-` | La cola duradera de la que el `subscriber` lee las órdenes, vinculada a `EVENT_EXCHANGE` con las dos claves de enrutamiento de las órdenes |
| `ORDER_RETRY_QUEUE` | `<ORDER_QUEUE>.retry` | `subscriber` | Letras minúsculas, dígitos, `.`, `_` y `-` | Cola en la que espera `ORDER_RETRY_DELAY_MS` un mensaje que no se pudo guardar antes de volver a intentarse |
| `ORDER_DEAD_LETTER_QUEUE` | `<ORDER_QUEUE>.dead` | `subscriber` | Letras minúsculas, dígitos, `.`, `_` y `-` | Cola de los mensajes que agotaron sus intentos. Puede ser una sola cola compartida con otros servicios |
| `ORDER_PREFETCH` | `16` | `subscriber` | De 1 a 1000 | Órdenes que se mantienen a la vez |
| `ORDER_MAX_ATTEMPTS` | `5` | `subscriber` | De 1 a 100 | Entregas de una orden que no se pudo guardar antes de que vaya a `ORDER_DEAD_LETTER_QUEUE` |
| `ORDER_RETRY_DELAY_MS` | `10000` | `subscriber` | Número entero, al menos 100 | Cuánto espera en `ORDER_RETRY_QUEUE` una orden que no se pudo guardar |
| `EVENT_SIGNATURE_CHECK_OFF_ACCEPTED` | `false` | `subscriber` | `true`, `false` | Un `subscriber` desplegado (`SERVICE_ENVIRONMENT` o `NODE_ENV` en `production`) no arranca mientras `EVENT_SIGNATURE_CHECK` sea `off`: cualquiera que pueda publicar en el exchange podría pedir permisos. `true` lo arranca igualmente, como una decisión escrita allí donde se despliega |

## Worker

| Variable | Valor predeterminado | Lo leen | Valores | Qué hace |
|---|---|---|---|---|
| `WORKER_CONCURRENCY` | `8` | `worker` | De 1 a 256 | Trabajos simultáneos, repartidos entre los tipos de trabajo: 40% avisos, 30% comprobaciones de subidas, 20% para cada uno de páginas de sincronización, permisos de lectura y adjuntos de órdenes, y uno para cada uno de los demás |
| `WORKER_MAX_ATTEMPTS` | `10` | `worker` | De 1 a 50 | Intentos de un trabajo antes de que termine en `FAILED`. Con 10, las esperas entre ellos llegan hasta 2, 4, 8 … 512 segundos |
| `WORKER_POLL_MIN_MS` | `500` | `worker` | Número entero, al menos 50 | Primera espera, en milisegundos, después de encontrar la cola vacía |
| `WORKER_POLL_MAX_MS` | `5000` | `worker` | Número entero, al menos 100 | Espera máxima entre consultas cuando la cola sigue vacía. También fija la reserva de un trabajo: diez veces este valor, y al menos cinco minutos |
| `UPLOAD_VERIFICATION_INTERVAL_MS` | `5000` | `api`, `worker` | Número entero, al menos 500 | Cada cuánto busca el `worker` el contenido de un archivo nuevo durante sus dos primeros minutos. Después busca cada 3 intervalos hasta el cuarto de hora, cada 12 hasta la hora y cada 60 a partir de ahí |
| `LIBRARY_SYNC_INTERVAL_MINUTES` | `0` | `worker` | De 0 a 10080 | Minutos entre las sincronizaciones que el `worker` inicia por su cuenta de cada biblioteca cuyo proveedor lista sus archivos; `0` las desactiva |
| `LIBRARY_SYNC_MAX_DELETE_PERCENT` | `20` | `worker` | De 0 a 100 | Una sincronización, programada o pedida, que eliminaría más de esta parte de los archivos de una biblioteca no elimina ninguno y publica `notification_generated`; tampoco elimina nada la que recibe un listado vacío de una biblioteca con archivos |
| `LIBRARY_SYNC_MAX_CONFIRMATIONS` | `1000` | `worker` | De 0 a 1000000 | Un archivo que la sincronización no listó solo se elimina cuando su proveedor dice que no lo tiene, una llamada por archivo; pasado este número de llamadas, el resto se retiene y la tarea termina `partial` |
| `JOB_MAX_RUNTIME_MS` | `900000` | `worker` | Número entero, al menos 1000 | Duración máxima de una ejecución de un trabajo, de cualquier tipo: pasada, la ejecución cuenta como un intento fallido, se aborta toda llamada a un proveedor que siga haciendo y el trabajo se reintenta con la espera del worker |
| `ORDER_REQUESTER_LIBRARIES` | Vacío | `worker` | `<requester>=<biblioteca>\|<biblioteca>,<requester>=*` | Qué bibliotecas alcanzan las órdenes de cada solicitante, siendo una biblioteca `<provider>` o `<provider>/<external id>`; un solicitante que no aparece no alcanza ninguna y sus órdenes se rechazan como `file_not_found`. Vacío deja que toda orden alcance toda biblioteca, y el `worker` lo avisa una vez |
| `ORDER_PENDING_RETRY_MS` | `30000` | `worker` | Número entero, al menos 100 | Cada cuánto vuelve a mirar una orden de permiso para un archivo cuyo contenido no ha llegado, o que su proveedor prepara; se responde cuando se emite el permiso o el archivo falla o caduca |
| `OUTBOX_ANSWER_ALERT_ATTEMPTS` | `10` | `worker` | De 1 a 1000 | Tras este número de devoluciones del broker, una respuesta a una orden que nadie recoge, salvo las de `revoke_read_grant`, publica `notification_generated` (`order_answer_undeliverable`); la respuesta se queda y se sigue intentando |
| `AUTH_KEYS_FILE`, `AUTH_KEYS_RELOAD_SECONDS` | Ninguno, `30` | `api`, `worker` | Como en [Acceso](#acceso) | El `worker` también lee el archivo de claves, para volver a comprobar al ejecutar un lote la clave que lo pidió: una clave retirada, desactivada o caducada hace fallar la tarea (`requester_revoked`), un ámbito retirado también (`scope_missing`). Sin él, un lote se ejecuta con el acceso que tenía al pedirse |
| `RETENTION_INTERVAL_MS` | `3600000` | `worker` | Número entero, al menos 1000 | Cada cuánto pone en cola el `worker` el borrado de los registros antiguos |
| `RETENTION_FINISHED_JOB_DAYS` | `7` | `worker` | Días, al menos 1 | Trabajos completados, cancelados u omitidos, desde su último cambio |
| `RETENTION_FAILED_JOB_DAYS` | `30` | `worker` | Días, al menos 1 | Trabajos fallidos, desde su último cambio, y las respuestas guardadas de las órdenes en `operations.order_answer`, que sobreviven a los mensajes del outbox y del inbox |
| `RETENTION_PROVIDER_CALL_DAYS` | `30` | `worker` | Días, al menos 1 | Filas de `operations.provider_call` |
| `RETENTION_AUDIT_DAYS` | `365` | `worker` | Días, al menos 1 | Líneas de `operations.audit_log`, y los recuentos de avisos rechazados de `operations.notice_rejection` |
| `RETENTION_MESSAGE_DAYS` | `7` | `worker` | Días, al menos 1 | Eventos ya publicados, desde que se escribieron, y órdenes de la bandeja de entrada ya tratadas, desde que se recibieron |
| `RETENTION_METRIC_DAYS` | `30` | `worker` | Días, al menos 1 | Métricas de la biblioteca de mensajería |
| `RETENTION_TASK_DAYS` | `30` | `worker` | Días, al menos 1 | Tareas, desde su final |
| `RETENTION_GRANT_DAYS` | `7` | `worker` | Días, al menos 1 | Permisos de lectura, desde su revocación o su caducidad |

## Docker Compose

Estas las lee `etc/compose/docker-compose.yaml` desde el shell, no los procesos:

| Variable | Valor predeterminado | Qué hace |
|---|---|---|
| `FILE_MANAGER_IMAGE` | `ghcr.io/didactika/file-manager-service:1.0.0` | La imagen de los cuatro procesos |
| `FILE_MANAGER_MIGRATE_IMAGE` | `ghcr.io/didactika/file-manager-service:1.0.0-migrate` | La imagen de migración |
| `FILE_MANAGER_ENV_FILE` | `./file-manager.env` | El archivo de configuración que leen todos los procesos |
| `FILE_MANAGER_PORT` | `3000` | El puerto de la máquina en el que se publica la API |
| `EVENTS_ENABLED` | `false` | Se pasa a todos los procesos. Fíjela a `true` con `--profile events` |
| `POSTGRES_PASSWORD` | Obligatoria | La contraseña del contenedor de PostgreSQL; debe coincidir con `DATABASE_URL` |
| `RABBITMQ_PASSWORD` | `change-me` | La contraseña del usuario `file-manager` del contenedor de RabbitMQ; debe coincidir con `RABBITMQ_URL` |

## Herramienta de medición

`tools/bench.mjs`, que usa [Rendimiento](page:studies/performance), lee `BENCH_BASE_URL` (`http://127.0.0.1:3000`), `BENCH_KEY` (obligatoria), `BENCH_FILES` (`500`), `BENCH_CONCURRENCY` (`16`) y `BENCH_UPLOAD_MIB` (`256`). Ningún proceso del servicio las lee.

## Quién lee qué

| Grupo | `api` | `worker` | `publisher` | `subscriber` |
|---|---|---|---|---|
| Servicio, base de datos | Sí | Sí | Sí | Sí |
| API | Sí | Validado; usa `PUBLIC_BASE_URL` | | |
| Acceso | Sí | | | |
| Secretos, proveedores | Sí | Sí | | |
| Eventos | Sí | Sí | `EVENT_NAMESPACE` | Sí |
| Bus de mensajes | | | Sí | Sí |
| Seguridad de los mensajes | Sí | Sí | | Sí |
| Subscriber | | | | Sí |
| Worker | | Sí | | |
