---
title: Despliegue y dimensionamiento
summary: Cuántos procesos de cada tipo ejecutar, los núcleos y la memoria que ocupan, cómo se relacionan la concurrencia del worker, los límites de llamadas a los proveedores y las conexiones a la base de datos, el tráfico de subidas y lecturas a través del servicio, y qué conviene saber sobre Docker Compose, Kubernetes, las políticas de red y las actualizaciones.
order: 120
---

Esta guía ayuda a decidir cuántos procesos ejecutar, con cuánta memoria, y cómo se relacionan entre sí los ajustes que limitan el trabajo. [Instalación](page:getting-started/installation) indica los pasos; [Variables de entorno](page:reference/environment-variables), todos los ajustes.

## Cuántos procesos

| Proceso | Cuántos | Por qué |
|---|---|---|
| `api` | Dos o más | No guarda estado, así que sus copias son intercambiables detrás de un balanceador de carga. La base de Kubernetes ejecuta dos, el overlay de ejemplo tres, y un presupuesto de interrupciones mantiene al menos uno en marcha |
| `worker` | Uno, más cuando crece la cola | Los workers reclaman los trabajos de forma atómica y nunca toman el mismo. Con más workers se ejecutan más avisos, comprobaciones y órdenes a la vez |
| `publisher` | Uno | Uno basta para la bandeja de salida; un segundo es seguro, porque cada fila se reclama con una reserva y se envía una vez. No hace falta con `EVENTS_ENABLED=false` |
| `subscriber` | Uno | Solo valida y guarda órdenes. No hace falta cuando ningún servicio envía órdenes |
| Migración | Una vez por versión | Antes de que arranquen los procesos de la nueva versión |

Todos los procesos se conectan a PostgreSQL; solo el `publisher` y el `subscriber` se conectan a RabbitMQ; solo la API y el `worker` llaman a los proveedores.

## Recursos

| Proceso | Lo que pide en la base de Kubernetes | Límite | Notas |
|---|---|---|---|
| `api` | 100m CPU, 192 MiB | 512 MiB | Transporta el contenido de las subidas y las lecturas a través del servicio |
| `worker` | 100m CPU, 192 MiB | 512 MiB | |
| `publisher` | 50m CPU, 128 MiB | 256 MiB | |
| `subscriber` | 50m CPU, 128 MiB | 256 MiB | |
| Migración | 50m CPU, 128 MiB | 512 MiB | Se ejecuta una vez |

Un estudio midió un proceso de la API en un portátil (Windows 11, Node.js 24, PostgreSQL 17 en la misma máquina, módulo de disco local): 282 MiB en reposo, y 61 MiB más mientras transmitía 1 GiB a través del servicio, tanto al subir como al leer. La memoria no crece con el tamaño del contenido, porque el contenido se reenvía a medida que llega y nunca se tiene entero. El mismo estudio midió 2328 lecturas de un archivo por segundo con 16 clientes. Véase [Rendimiento](page:studies/performance) para todas las cifras y cómo se midieron.

## Cómo se relacionan los ajustes

### El worker

`WORKER_CONCURRENCY` (8) se reparte entre los tipos de trabajo:

| Trabajo | Parte | Con 8 | Con 16 |
|---|---|---|---|
| `PROVIDER_NOTIFICATION` | 40% | 3 | 6 |
| `UPLOAD_VERIFICATION` | 30% | 2 | 5 |
| `LIBRARY_SYNC_PAGE` | 20% | 2 | 3 |
| `ISSUE_READ_GRANT` | 20% | 2 | 3 |
| `STORE_ATTACHMENT` | 20% | 2 | 3 |
| `LIBRARY_SYNC`, `BATCH_UPDATE`, `BATCH_DELETE`, `RETENTION_CLEANUP` | Fija | 1 cada uno | 1 cada uno |

Cada parte se redondea y es al menos 1, así que un `worker` puede ejecutar a la vez hasta la suma de la columna, más que `WORKER_CONCURRENCY`. Suba `WORKER_CONCURRENCY` cuando un tipo mantenga trabajo acumulado en `GET /v1/operations/queue`, o ejecute otro `worker`.

### Llamadas a los proveedores

`PROVIDER_MAX_CONCURRENCY` (8) limita las llamadas simultáneas *por módulo de proveedor y por proceso*. Con dos procesos de la API y un `worker`, pueden llegar a la vez hasta 24 llamadas a un mismo proveedor. Bájelo cuando un proveedor limite las peticiones (responde `429`); súbalo cuando las llamadas esperen en el servicio mientras el proveedor tiene margen. Cada llamada que espera su turno suma tiempo a la petición que la necesita.

`PROVIDER_TIMEOUT_MS` (30 segundos) detiene una llamada HTTP de los módulos WebDAV y Bunny que tarde más; las transferencias de contenido no tienen límite de tiempo. `PROVIDER_MAX_ATTEMPTS` (4) es el número total de intentos ante un fallo pasajero.

### La base de datos

Cada proceso mantiene su propio grupo de conexiones a PostgreSQL: como máximo `DB_CONNECTION_LIMIT` conexiones (10), y una consulta espera como máximo `DB_POOL_TIMEOUT` segundos (20) a que quede una libre antes de fallar. Suba el límite de un `worker` cuyo `WORKER_CONCURRENCY` sea alto, ya que los trabajos que ejecuta a la vez comparten su grupo. Cuente los procesos de todos los tipos al dimensionar las conexiones de la base de datos: la API, los workers, los publishers y los subscribers mantienen conexiones. Detrás de un PgBouncer en modo transacción, fije `DB_PGBOUNCER=true`.

`DB_TRANSACTION_MAX_WAIT_MS` (30 segundos) es cuánto espera una transacción a una conexión, y `DB_TRANSACTION_TIMEOUT_MS` (5 minutos), cuánto puede durar.

### El contenido a través del servicio

Con el disco local, WebDAV y Bunny Storage sin clave de token, cada subida y cada lectura pasan por la API. Planifique su red para ello: el estudio midió 542 MiB/s al subir y 630 MiB/s al leer 1 GiB en una máquina. `PROXY_UPLOAD_MAX_BYTES` (5 GiB) limita una subida a través del servicio. Un proxy o un ingress delante de la API debe aceptar cuerpos de ese tamaño y mantener la conexión abierta durante toda la transferencia.

Con S3, Google Cloud Storage, Azure, Bunny Stream y una zona de Bunny Storage con clave de token, el contenido nunca toca el servicio: dimensione la API solo para las peticiones.

### Permisos

| Ajuste | Valor predeterminado | Relación |
|---|---|---|
| `UPLOAD_GRANT_SECONDS` | 3600 | El tiempo que tiene un cliente para enviar el contenido. Súbalo para subidas muy grandes por enlaces lentos |
| `READ_GRANT_MAX_SECONDS` | 86400 | La vida máxima de un permiso de lectura, y la vida de uno creado sin `expires_in_seconds` |
| `READ_URL_SECONDS` | 300 | La vida de cada dirección del proveedor a la que redirige un permiso. Un reproductor que lee un vídeo largo vuelve a pedir el permiso tras ese tiempo y gasta un uso |
| `UPLOAD_VERIFICATION_MAX_HOURS` | 48 | Cuánto tiempo sigue el `worker` comprobando un contenido que no ha llegado |

### Mensajes

El `publisher` lee la bandeja de salida cada `PUBLISH_INTERVAL_MS` (2 segundos) y envía hasta `PUBLISH_BATCH_SIZE` (100) eventos cada vez. Una sincronización que adopta muchos archivos escribe dos eventos por cada archivo disponible; el estudio publicó 4000 eventos para 2000 archivos. Baje el intervalo o suba el lote si los eventos esperan demasiado en la bandeja de salida. El `subscriber` mantiene hasta `ORDER_PREFETCH` (16) órdenes a la vez.

### Retención

El `worker` borra los registros antiguos una vez cada `RETENTION_INTERVAL_MS` (una hora), 5000 filas por sentencia. Las variables `RETENTION_*` fijan cuánto se conserva cada tipo; véase [Operación](page:guides/operations). Una retención más corta mantiene pequeñas las tablas; el registro de auditoría se conserva un año por defecto.

## Docker Compose

El archivo de Compose ejecuta todo en una máquina: conviene para un único servidor, para pruebas y para instalaciones con el módulo de disco local. La API y el `worker` comparten el volumen `local-files` en `/data`, que necesita el módulo local. Solo la API publica un puerto. Ponga delante un proxy inverso con HTTPS y fije `PUBLIC_BASE_URL` con la dirección pública.

## Kubernetes

La base despliega dos pods de la API, un `worker`, un `publisher`, un `subscriber` y el job de migración, con actualizaciones de la API que añaden un pod nuevo antes de retirar uno antiguo. El `worker` tiene 60 segundos para detenerse; los demás, 30.

### Políticas de red

La base tiene dos políticas para el tráfico entrante:

| Política | Pods | Permite |
|---|---|---|
| `file-manager` | API | El puerto 3000, desde los pods de su espacio de nombres y desde el espacio de nombres `ingress` |
| `file-manager-no-ingress` | `worker`, `publisher`, `subscriber` | Nada |

Si su controlador de ingress está en un espacio de nombres con otro nombre, cambie la etiqueta de la política. El tráfico saliente no está restringido; si añade políticas de salida, la API y el `worker` necesitan los proveedores y la base de datos, y el `publisher` y el `subscriber`, la base de datos y el broker de mensajes. La API debe ser accesible desde donde los clientes envían las subidas a través del servicio y leen los permisos, y desde Bunny Stream cuando envía avisos.

### Secretos y archivos

| Secreto | Montado en | Contiene |
|---|---|---|
| `file-manager-env` | Todos los pods, como variables | `DATABASE_URL`, `RABBITMQ_URL` |
| `file-manager-files` | API, `worker`, `subscriber`, en `/run/secrets/file-manager`, solo lectura, modo `0400` | `keys.json`, `master.key` |

La base no monta ningún directorio de secretos de los proveedores ni claves para los mensajes: añada un secreto propio como volumen y apunte a él `SECRETS_DIR` y las variables `EVENT_*_FILE`. Solo la API lee `keys.json`; la API y el `worker` leen `master.key`.

La base monta un directorio vacío en `/data` en cada pod de la API y del `worker`, privado del pod y que se pierde con él. El módulo de disco local necesita un único directorio compartido por todos los pods de la API y del `worker`: monte ahí un volumen persistente compartido, o no active el módulo, como hace el overlay de ejemplo (`PROVIDERS=s3,bunny-stream`).

## Actualizar

1. Lea `CHANGELOG.md`.
2. Ejecute primero la migración de la nueva versión. Las migraciones solo añaden; los procesos antiguos siguen funcionando mientras se ejecuta.
3. Despliegue los procesos nuevos. La API deja de aceptar conexiones y termina sus peticiones; el `worker` termina o devuelve sus trabajos en diez segundos; el `publisher` y el `subscriber` terminan lo que tienen. Los trabajos y los mensajes viven en la base de datos, así que no se pierde nada de lo que está en cola.
4. Compruebe `/health/ready`, la cola y los registros.
