---
title: Datos
summary: La base de datos del servicio, sus tres esquemas, todas las tablas, lo que guarda cada una y durante cuánto tiempo, y las reglas que siguen los datos.
order: 20
---

# Datos

El servicio usa una base de datos PostgreSQL con tres esquemas: `file_manager` para las bibliotecas, los archivos y lo que les pertenece, `operations` para el trabajo del servicio y `resilientmq` para los mensajes. Solo `_prisma_migrations`, el registro de las migraciones aplicadas, está en `public`. La imagen de migración aplica las migraciones con Prisma antes de que arranque una nueva versión. El servicio nunca guarda el contenido de un archivo ni de un adjunto.

## `file_manager`

![Las tablas del esquema file_manager y cómo se relacionan](./data-model.svg)

| Tabla | Guarda | Se conserva |
|---|---|---|
| `library` | Cada biblioteca: proveedor, identificador externo (únicos en conjunto), nombre, ajustes | Hasta que se elimina |
| `library_credential` | Una fila por cada credencial de una biblioteca: su nombre, `source` (`value` o `reference`), el valor cifrado o la referencia, los cuatro últimos caracteres de un valor largo, cuándo se fijó | Hasta que se elimina la biblioteca; una credencial se sustituye, nunca se elimina por separado |
| `file` | El registro de cada archivo: `uuid`, carpeta, nombre, tipo de medio, tamaño, duración, idiomas, estado (`pending`, `available`), huella, la referencia en el proveedor (única dentro de la biblioteca), lo que muestra el módulo, metadatos, cuándo lo vio por última vez una sincronización | Hasta que se borra |
| `folder` | Las carpetas creadas de forma explícita o por un archivo que se puso en ellas, por ruta (única dentro de la biblioteca) | Hasta que se borra |
| `attachment` | La ficha de cada adjunto: tipo y clave (únicos dentro del archivo), etiqueta, idioma, origen, huella, tipo de medio, tamaño, la referencia en el proveedor | Hasta que se borra, o con su archivo |
| `upload` | Las subidas pendientes: protocolo, el SHA-256 del token de una subida a través del servicio, caducidad | Hasta que termina la subida a través del servicio, o hasta que la retención la encuentra caducada |
| `access_grant` | Los permisos de lectura: `uuid`, variante, el SHA-256 del token (único), caducidad, usos permitidos y realizados, revocación, quién lo creó | `RETENTION_GRANT_DAYS` después de su revocación o su caducidad |
| `task` | El trabajo largo: `uuid`, tipo, estado, biblioteca, contadores, resultado, quién lo pidió | `RETENTION_TASK_DAYS` después de que termina |

Eliminar una biblioteca elimina en cascada sus credenciales, sus archivos, sus carpetas y, a través de sus archivos, sus adjuntos, sus subidas y sus permisos. Borrar un archivo elimina del mismo modo sus adjuntos, sus subidas y sus permisos.

## `operations`

| Tabla | Guarda | Se conserva |
|---|---|---|
| `process_queue` | Los trabajos: tipo, estado, detalles, prioridad, intentos, una `dedupe_key` única, cuándo vence, la reserva y el último error | `RETENTION_FINISHED_JOB_DAYS` (completados, cancelados, omitidos) o `RETENTION_FAILED_JOB_DAYS` (fallidos, información ausente), desde el último cambio |
| `webservice_log` | Una fila por cada intento de cada llamada a un proveedor: `<module>.<operation>`, estado, y detalles con la biblioteca, el asunto, el intento, la duración y el fallo | `RETENTION_PROVIDER_CALL_DAYS` |
| `audit_log` | Quién hizo qué y cada rechazo: sujeto, acción, objetivo, el `uuid` del objetivo, resultado | `RETENTION_AUDIT_DAYS` |
| `deleted_record` | Las marcas de los archivos borrados: la biblioteca y la referencia en el proveedor, cuándo se borró | `RETENTION_DELETED_RECORD_DAYS`, desde el borrado |

## `resilientmq`

Las tablas de la biblioteca de mensajería, con el `EVENT_NAMESPACE` del servicio en cada fila.

| Tabla | Guarda | Se conserva |
|---|---|---|
| `outbox_events` | Cada evento escrito, con su tipo, su clave de enrutamiento, sus propiedades, su cuerpo y su estado de publicación; la reclamación, la reserva y el token de exclusión del `publisher` | `RETENTION_MESSAGE_DAYS` después de escribirse, una vez publicado |
| `inbox_events` | Cada orden que recibió el `subscriber`, por su identificador de mensaje | `RETENTION_MESSAGE_DAYS` después de recibirse, una vez tratada |
| `metric_events` | Métricas del `publisher` y del `subscriber`, cuando `RESILIENTMQ_METRICS_ENABLED` está activada | `RETENTION_METRIC_DAYS` |

## Reglas que siguen los datos

- Nada se copia entre tablas: una línea de registro nombra su objeto por `uuid`, y el objeto se lee de su propia tabla cuando hace falta.
- Ningún identificador interno sale de la base de datos; todo identificador que muestran la API y los eventos es un `uuid`.
- Las credenciales nunca se guardan en claro; los tokens de los permisos y de las subidas se guardan solo como SHA-256; las claves de servicio no están en la base de datos, sino en el archivo de claves, como huellas Argon2id.
- Las horas se guardan con precisión de milisegundos y con zona horaria.
- Las migraciones solo añaden; no eliminan datos.
