---
id: DES
status: draft
origin: code
sourceOfTruth: code
---

# Diseño

## Arquitectura

El servicio de gestión de archivos es una aplicación NestJS sobre Fastify, escrita en TypeScript, con Prisma sobre PostgreSQL y la biblioteca de mensajería `@resilientmq` sobre RabbitMQ. Guarda un registro de cada archivo de un proveedor de almacenamiento y habla con cada proveedor mediante un módulo sobre un núcleo común. Nunca guarda el contenido de un archivo.

Una sola imagen se ejecuta como cuatro procesos. Cada punto de entrada nombra su entorno de ejecución en `RUNTIME_NAME` antes de cargar `app.module.ts`, que carga solo los módulos de ese entorno; el entorno solo se valida para las variables que ese proceso lee.

| Proceso | Punto de entrada | Qué hace | Con quién habla |
| --- | --- | --- | --- |
| `api` | `src/main.api.ts` | La API HTTP v1: bibliotecas, archivos, carpetas, adjuntos, permisos, subidas a través del servicio, avisos de los proveedores, tareas, cola, métricas y salud. No ejecuta trabajo en segundo plano. | La base de datos; los proveedores |
| `worker` | `src/main.worker.ts` | Ejecuta los trabajos de la cola: avisos, comprobaciones de subida, sincronizaciones, lotes, órdenes, retiradas en los proveedores y retención. Pueden ejecutarse varias réplicas; cada trabajo lo toma una. | La base de datos; los proveedores |
| `publisher` | `src/main.publisher.ts` | Envía al intermediario de mensajes los eventos de la bandeja de salida. | La base de datos; el intermediario |
| `subscriber` | `src/main.subscriber.ts` | Toma las órdenes del intermediario, las comprueba, las guarda en la bandeja de entrada y pone en la cola un trabajo por orden. No llama a ningún proveedor. | El intermediario; la base de datos |

La misma imagen incluye `keys` (`src/main.keys.ts`), una orden que crea claves de servicio o claves de mensajes, las imprime y termina. Una segunda imagen, `migrate`, aplica las migraciones de la base de datos antes de que arranque una versión nueva.

El código se organiza por funcionalidad, una carpeta por módulo bajo `src/modules/`:

- **Acceso**: `auth` (claves de servicio comprobadas con Argon2id, tokens, permisos y las bibliotecas que una identidad puede ver) y `audit` (quién hizo qué y cada rechazo).
- **Dominio**: `libraries`, `files`, `folders`, `attachments`, `grants`, `uploads`, `webhooks` y `tasks`, una funcionalidad cada uno. `FileStateService` es el único lugar que cambia el estado de un archivo.
- **Proveedores**: el núcleo (`StorageProvider`, `ObjectStoreProvider`, `ProviderRegistry`, `ProviderCallsService`) y siete módulos: `local`, `s3`, `gcs`, `azure-blob`, `webdav`, `bunny-storage` y `bunny-stream`.
- **Mensajes**: `events` (la bandeja de salida, el publisher, las firmas y los campos sellados) y `orders` (el subscriber y la única respuesta de cada orden).
- **Trabajo en segundo plano**: `queue` (la cola de trabajos en PostgreSQL) y `worker` (los ejecutores de cada tipo de trabajo).
- **Operación**: `operations` (cola, métricas y salud), `secrets` (cifrado de credenciales) y `extensions` (módulos de la API añadidos por configuración).

Cada `interface` y `type` vive en un fichero de declaraciones `src/types/<funcionalidad>/<nombre>.types.d.ts` (tests: `tests/support/types/`); los valores de ejecución, como los esquemas zod y las constantes, se quedan en su módulo y los tipos los referencian con `import type`.

Tres elecciones dan forma al diseño. Primero, **cada cambio escribe su evento en su propia transacción**, mediante la bandeja de salida, de modo que un evento se publica si y solo si su cambio se guardó, y un intermediario caído retrasa los eventos sin perderlos. Segundo, **el trabajo en segundo plano vive en una tabla de la misma base de datos**, que se toma con `FOR UPDATE SKIP LOCKED`, de modo que un trabajo se pone en la cola en la transacción del cambio que lo necesita y no hace falta otro almacén. Tercero, **el proveedor es la fuente de verdad del contenido**: el servicio guarda registros y lee el estado en el proveedor cada vez que un aviso, una subida o una sincronización dicen que algo cambió.

## Clases de diseño

![Clases de diseño](./class-diagram.svg)

### Servicios de dominio

![Clases de diseño: servicios de dominio](./class-diagram-domain.svg)

### Proveedores

![Clases de diseño: proveedores](./class-diagram-providers.svg)

### Órdenes

![Clases de diseño: órdenes](./class-diagram-orders.svg)

### Trabajos y eventos

![Clases de diseño: trabajos y eventos](./class-diagram-work.svg)

`StorageProvider` es la base de todos los módulos. Lo que un módulo no implementa recae en valores por defecto que responden `501 not_supported`, salvo la dirección de lectura, cuyo valor por defecto hace que el servicio transmita el contenido, y las variantes, cuyo valor por defecto es solo el original. `ObjectStoreProvider` convierte cinco operaciones sobre claves en archivos, adjuntos, borrado y listado, con una sola disposición bajo el prefijo opcional de la biblioteca:

| Clave | Contiene |
| --- | --- |
| `files/<uuid>/content` | El contenido de un archivo creado por el servicio |
| `files/<uuid>/attachments/<kind>/<key>` | Sus adjuntos |
| `.file-manager/attachments/<fingerprint>/<kind>/<key>` | Los adjuntos de un archivo adoptado del almacén |

`ProviderCallsService` envuelve cada llamada a un proveedor: como mucho `PROVIDER_MAX_CONCURRENCY` a la vez por módulo y proceso, reintentos de los fallos pasajeros con esperas crecientes hasta `PROVIDER_MAX_ATTEMPTS`, un tiempo límite en las llamadas HTTP y una fila por intento en `operations.provider_call`.

## Componentes

![Componentes](./components/components.svg)

El servicio depende de tres sistemas que no son suyos: los proveedores de almacenamiento, una base de datos PostgreSQL y un intermediario RabbitMQ. El intermediario solo hace falta cuando los eventos están activados (`EVENTS_ENABLED`).

## Despliegue

![Despliegue](./deployment/deployment.svg)

El repositorio incluye dos formas de ejecutar el servicio, con la misma imagen y las mismas variables:

| Qué | Compose (`etc/compose/docker-compose.yaml`) | Kubernetes (`etc/kubernetes/`) |
| --- | --- | --- |
| `api` | Un contenedor, puerto 3000 | Un despliegue de 2 réplicas, un servicio en el puerto 80, disponibilidad en `/health/ready` y vida en `/health/live`, y un presupuesto de interrupción que mantiene al menos una |
| `worker` | Un contenedor | Un despliegue de 1 réplica |
| `publisher` y `subscriber` | Un contenedor cada uno, en el perfil `events` | Un despliegue de 1 réplica cada uno |
| Migraciones | El contenedor `migrate`, al que esperan los demás | El trabajo `migrate`, reintentado hasta 3 veces |
| Base de datos | `postgres:17-alpine` con un volumen | Un PostgreSQL externo, indicado en `DATABASE_URL` |
| Intermediario | `rabbitmq:4-alpine` con un volumen, en el perfil `events` | Un RabbitMQ externo, indicado en `RABBITMQ_URL` |
| Secretos | `./secrets` montado en solo lectura en `/run/secrets/file-manager` | Un secreto montado en solo lectura en `/run/secrets/file-manager` |
| Archivos de una biblioteca `local` | El volumen `local-files` en `/data` | Un directorio vacío en `/data` |
| Endurecimiento | Raíz de solo lectura, sin capacidades, `no-new-privileges` | Usuario sin privilegios, raíz de solo lectura, sin capacidades, sin token de la cuenta de servicio, y políticas de red que solo dejan recibir tráfico a `api` |

## Modelo de datos

![Modelo de datos](./data-model/data-model.svg)

![Modelo de datos: lo que cuelga de un archivo](./data-model/data-model-files.svg)

La base de datos tiene tres esquemas. Solo `_prisma_migrations` vive en `public`. Las fechas se guardan con precisión de milisegundos y zona horaria; cada identificador que sale de la base de datos es un `uuid`.

`file_manager` guarda las bibliotecas, los archivos y lo que les pertenece:

| Tabla | Guarda | Se conserva |
| --- | --- | --- |
| `library` | Cada biblioteca: su proveedor e id externo (únicos juntos), nombre y ajustes | Hasta que se quita |
| `library_credential` | Una fila por credencial: su nombre, `value` (cifrado con AES-256-GCM) o `reference`, los cuatro últimos caracteres de un valor largo y cuándo se fijó | Hasta que se quita la biblioteca; una credencial se sustituye, nunca se quita sola |
| `file` | El registro de cada archivo: `uuid`, carpeta, nombre, tipo de medio, tamaño, duración, estado (`pending_upload`, `processing`, `available`, `failed`, `expired`), huella, la referencia en el proveedor (única dentro de la biblioteca), metadatos y cuándo lo vio por última vez una sincronización | Hasta que se borra |
| `folder` | Las carpetas, por ruta (única dentro de la biblioteca) | Hasta que se borra |
| `attachment` | La ficha de cada adjunto: tipo y clave (únicos dentro del archivo), etiqueta, idioma, origen, huella, tipo de medio, tamaño y la referencia en el proveedor | Hasta que se borra, o con su archivo |
| `upload` | Las subidas pendientes: protocolo, el SHA-256 del token de una subida a través del servicio y la caducidad | Hasta que termina la subida, o hasta que la retención la encuentra caducada |
| `access_grant` | Los permisos de lectura: `uuid`, variante, el SHA-256 del token, caducidad, usos permitidos y hechos, revocación y quién lo creó | `RETENTION_GRANT_DAYS` después de su revocación o caducidad |
| `task` | El trabajo largo: `uuid`, tipo, estado, biblioteca, contadores, resultado y quién lo pidió | `RETENTION_TASK_DAYS` después de terminar |

Quitar una biblioteca quita sus credenciales, archivos y carpetas y, a través de sus archivos, sus adjuntos, subidas y permisos.

`operations` guarda el trabajo del servicio:

| Tabla | Guarda | Se conserva |
| --- | --- | --- |
| `process_queue` | Los trabajos: tipo, estado, detalles, prioridad, intentos, una `dedupe_key` única, cuándo toca, el bloqueo y el último error | `RETENTION_FINISHED_JOB_DAYS` si terminó, se canceló o se omitió; `RETENTION_FAILED_JOB_DAYS` si falló |
| `provider_call` | Una fila por intento de cada llamada a un proveedor, con la biblioteca, el sujeto, el intento, la duración y el fallo | `RETENTION_PROVIDER_CALL_DAYS` |
| `audit_log` | Quién hizo qué y cada rechazo: sujeto, acción, objetivo, el `uuid` del objetivo y el resultado | `RETENTION_AUDIT_DAYS` |
| `deleted_record` | Las marcas de los archivos borrados: la biblioteca y la referencia en el proveedor | `RETENTION_DELETED_RECORD_DAYS` |

`resilientmq` guarda las tablas de la biblioteca de mensajería, cada fila con el `EVENT_NAMESPACE` del servicio:

| Tabla | Guarda | Se conserva |
| --- | --- | --- |
| `outbox_events` | Cada evento escrito, su clave de enrutado, su cuerpo y su estado de publicación, y el bloqueo del publisher | `RETENTION_MESSAGE_DAYS` una vez publicado |
| `inbox_events` | Cada orden recibida, por el id de su mensaje | `RETENTION_MESSAGE_DAYS` una vez atendida |
| `metric_events` | Métricas del publisher y del subscriber, cuando `RESILIENTMQ_METRICS_ENABLED` está activado | `RETENTION_METRIC_DAYS` |

## Realizaciones de los casos de uso

| ID | Caso de uso | Secuencia |
| --- | --- | --- |
| UC-001 | [Registrar y mantener una biblioteca](./use-cases/registerLibrary/README.md) | [secuencia](./use-cases/registerLibrary/sequence.svg) |
| UC-002 | [Subir un archivo](./use-cases/uploadFile/README.md) | [secuencia](./use-cases/uploadFile/sequence.svg) |
| UC-003 | [Buscar archivos](./use-cases/openFiles/README.md) | [secuencia](./use-cases/openFiles/sequence.svg) |
| UC-004 | [Compartir un archivo con un permiso de lectura](./use-cases/shareFile/README.md) | [secuencia](./use-cases/shareFile/sequence.svg) |
| UC-005 | [Leer un archivo con un permiso](./use-cases/readSharedFile/README.md) | [secuencia](./use-cases/readSharedFile/sequence.svg) |
| UC-006 | [Guardar los adjuntos de un archivo](./use-cases/keepAttachments/README.md) | [secuencia](./use-cases/keepAttachments/sequence.svg) |
| UC-007 | [Sincronizar una biblioteca](./use-cases/synchroniseLibrary/README.md) | [secuencia](./use-cases/synchroniseLibrary/sequence.svg) |
| UC-008 | [Recibir un aviso del proveedor](./use-cases/receiveProviderNotice/README.md) | [secuencia](./use-cases/receiveProviderNotice/sequence.svg) |
| UC-009 | [Operar el servicio](./use-cases/operateService/README.md) | [secuencia](./use-cases/operateService/sequence.svg) |
| UC-010 | [Pedir un permiso de lectura por el bus](./use-cases/orderReadGrant/README.md) | [secuencia](./use-cases/orderReadGrant/sequence.svg) |
| UC-011 | [Pedir un adjunto por el bus](./use-cases/orderAttachment/README.md) | [secuencia](./use-cases/orderAttachment/sequence.svg) |
| UC-012 | [Leer un archivo](./use-cases/openFile/README.md) | [secuencia](./use-cases/openFile/sequence.svg) |
| UC-013 | [Cambiar un archivo](./use-cases/editFile/README.md) | [secuencia](./use-cases/editFile/sequence.svg) |
| UC-014 | [Actualizar un archivo desde su proveedor](./use-cases/refreshFile/README.md) | [secuencia](./use-cases/refreshFile/sequence.svg) |
| UC-015 | [Borrar archivos](./use-cases/deleteFile/README.md) | [secuencia](./use-cases/deleteFile/sequence.svg) |
| UC-016 | [Listar las carpetas](./use-cases/openFolders/README.md) | [secuencia](./use-cases/openFolders/sequence.svg) |
| UC-017 | [Crear una carpeta](./use-cases/createFolder/README.md) | [secuencia](./use-cases/createFolder/sequence.svg) |
| UC-018 | [Borrar una carpeta](./use-cases/deleteFolder/README.md) | [secuencia](./use-cases/deleteFolder/sequence.svg) |
| UC-019 | [Pedir por el bus el contenido de un adjunto](./use-cases/orderAttachmentContent/README.md) | [secuencia](./use-cases/orderAttachmentContent/sequence.svg) |
| UC-020 | [Pedir por el bus la revocación de permisos de lectura](./use-cases/orderGrantRevocation/README.md) | [secuencia](./use-cases/orderGrantRevocation/sequence.svg) |
| UC-021 | [Crear claves](./use-cases/createKeys/README.md) | [secuencia](./use-cases/createKeys/sequence.svg) |
