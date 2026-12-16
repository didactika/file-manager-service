---
title: Operación
summary: Cómo saber si el servicio está sano, cómo leer la cola, las métricas, los registros, el registro de auditoría y el registro de llamadas a los proveedores, qué se borra y cuándo, qué vigilar y qué alertas configurar.
order: 130
---

Esta guía está dirigida a quien opera el servicio. Todo lo que aparece aquí se lee a través de la API con `operations:read`, en los registros de los procesos o en la base de datos.

## Estado de salud

| Ruta | Responde | Úsela para |
|---|---|---|
| `GET /health/live` | `200 { "status": "ok" }` mientras el proceso se ejecuta | Comprobar que está vivo: reinicie la API cuando falle |
| `GET /health/ready` | `200 { "status": "ok", "checks": { "database": "ok" } }`, o `503 { "status": "unavailable", "checks": { "database": "unavailable" } }` | Disponibilidad: envíe tráfico solo cuando responda `200` |

Ninguna de las dos necesita credencial, y solo la API las tiene. El `worker`, el `publisher` y el `subscriber` no tienen servidor HTTP: vigílelos a través de sus registros, la cola y la bandeja de salida. Un proceso que no llega a la base de datos al arrancar lo intenta cinco veces, esperando hasta cuatro segundos, y después se detiene.

## La cola

```bash
curl -H "authorization: Bearer fmk_ops.…" https://files.example.org/v1/operations/queue
```

```json
{
  "types": [
    { "type": "PROVIDER_NOTIFICATION", "pending": 4, "processing": 2, "retrying": 0, "failed": 0, "oldest_pending_seconds": 3 },
    { "type": "UPLOAD_VERIFICATION", "pending": 1, "processing": 0, "retrying": 0, "failed": 0, "oldest_pending_seconds": 45 }
  ]
}
```

| Campo | Significado |
|---|---|
| `type` | El tipo de trabajo; véase [Tareas y trabajos](page:concepts/tasks-and-jobs) |
| `pending` | En espera, que vencen ahora o más tarde |
| `processing` | En manos de un `worker` en este momento |
| `retrying` | Fallaron al menos una vez y esperan otro intento |
| `failed` | Terminaron en `FAILED` y la retención aún no los ha borrado |
| `oldest_pending_seconds` | Cuánto tiempo lleva vencido el trabajo pendiente más antiguo; `0` cuando todos los trabajos pendientes vencen en el futuro |

Un tipo aparece en cuanto tiene trabajos en la tabla. Las comprobaciones de subidas están en `pending` la mayor parte del tiempo, porque esperan entre una comprobación y otra; una cifra alta de `pending` de `UPLOAD_VERIFICATION` con un `oldest_pending_seconds` pequeño es normal.

## Métricas

```bash
curl -H "authorization: Bearer fmk_ops.…" https://files.example.org/v1/operations/metrics
```

```json
{
  "messaging": { "window_seconds": 3600, "published": 1840, "consumed": 1795, "retried": 3, "dead_lettered": 0, "reconnections": 0 },
  "queue": { "pending": 5, "processing": 3, "failed": 0 },
  "provider_calls": [{ "provider": "bunny-stream", "total": 2310, "failed": 4, "average_ms": 182 }],
  "grants": { "created": 312, "redeemed": 498, "refused": 2 },
  "dropped": { "audit_lines": 0, "provider_call_rows": 0 }
}
```

| Bloque | Qué cuenta, durante la última hora |
|---|---|
| `messaging` | Registros de la biblioteca de mensajería que escriben el `publisher` y el `subscriber`: mensajes publicados, órdenes consumidas, reintentadas y enviadas a la cola de mensajes fallidos, y reconexiones. Vacío cuando `RESILIENTMQ_METRICS_ENABLED=false` |
| `queue` | Trabajos pendientes, en proceso y fallidos en este momento, de todos los tipos |
| `provider_calls` | Llamadas a cada módulo de proveedor, las fallidas y su duración media en milisegundos, según el registro de llamadas a los proveedores |
| `grants` | Permisos de lectura creados en la última hora y los usos de esos permisos, y los canjes rechazados en la última hora porque un permiso había caducado, estaba revocado o no le quedaban usos, contados a partir del registro de auditoría |
| `dropped` | No en la última hora: las líneas de auditoría y las filas del registro de llamadas a los proveedores que el proceso que responde no pudo escribir y descartó desde que arrancó. Ambas se escriben por lotes y sin garantía, y una escritura fallida nunca hace fallar la llamada que registra; un número mayor que cero indica que la base de datos rechazó escrituras |

Con `Accept: text/plain`, las mismas cifras llegan en el formato de texto de Prometheus, un sistema de monitorización:

```text
file_manager_messages_published_last_hour 1840
file_manager_messages_consumed_last_hour 1795
file_manager_messages_retried_last_hour 3
file_manager_messages_dead_lettered_last_hour 0
file_manager_messages_reconnections_last_hour 0
file_manager_queue_pending 5
file_manager_queue_processing 3
file_manager_queue_failed 0
file_manager_provider_calls_last_hour{provider="bunny-stream"} 2310
file_manager_provider_calls_failed_last_hour{provider="bunny-stream"} 4
file_manager_provider_call_average_ms{provider="bunny-stream"} 182
file_manager_grants_created_last_hour 312
file_manager_grants_redeemed_last_hour 498
file_manager_grants_refused_last_hour 2
file_manager_audit_lines_dropped_total 0
file_manager_provider_call_rows_dropped_total 0
```

La ruta necesita una credencial con `operations:read`; configure su recolector de métricas para que la envíe.

## Registros

Cada proceso escribe en su salida estándar. `SERVICE_LOG_LEVEL` fija cuánto: `INFO` por defecto en producción, `DEBUG` en el resto.

| Proceso | Líneas que conviene conocer |
|---|---|
| Todos | `The <runtime> environment is not usable:` seguida de cada problema, cuando una variable falta o es incorrecta; `Database unreachable, retrying in <ms>ms (<n>/5)` |
| `api` | `Listening on port 3000`; `Loaded <n> service keys`; `The keys file could not be read; the previous keys stay: <reason>`; `Loaded the extension <name>`; cada `5xx` con su ruta y su traza |
| `worker` | `Started, polling from 500ms up to 5000ms`; una línea por trabajo: `<TYPE> #<id> — <result> in <s>s · <n> running · <m> left`; el motivo de cada trabajo que falla o se reintenta; `Recovered <n> process(es) whose lease had expired`; al detenerse, `Received SIGTERM, finishing the work in flight` y `Returned <n> unfinished process(es) to the queue` |
| `publisher` | `Publishing to <host> on the exchange <exchange>` |
| `subscriber` | `Taking orders from <queue> on the exchange <exchange>`; `Ignored the order <type> <id>: <problem>`; `Refused the order <type> <id>: <problem>` para un adjunto que no se valida; `Rejected the message <type> <id>: <reason>` para una firma o un campo sellado que no pasan las comprobaciones |

Los trabajos omitidos solo se registran en `DEBUG`, con su motivo.

## Auditoría

`operations.audit_log` guarda una línea por cada cambio, cada rechazo de la API, cada orden y cada uso de un permiso de lectura, sin contenido ni credenciales:

| Columna | Significado |
|---|---|
| `subject` | Quién: `key:<id>`, `token:<sub>`, `order:<requester or key>`, `grant` para un uso de un permiso de lectura, `provider:<module>` para un aviso, `anonymous` para una llamada sin una credencial válida |
| `action` | Qué: `create_file`, `update_file`, `delete_file`, `batch_update_files`, `batch_delete_files`, `register_library`, `update_library`, `remove_library`, `set_credentials`, `sync_library`, `create_folder`, `delete_folder`, `put_attachment`, `put_attachments`, `delete_attachment`, `create_grant`, `revoke_grant`, `redeem_grant`, `receive_notice`, o el método y la ruta de una llamada rechazada |
| `target`, `target_uuid` | La biblioteca, el archivo, el permiso o el adjunto al que se refería |
| `result` | `ok`, `unauthorized`, `forbidden`, `grant_expired`, `grant_revoked`, `grant_exhausted`, o el `reason_code` de una orden rechazada |

Las líneas se escriben en lotes, cada segundo o cada 100 líneas. Se conservan `RETENTION_AUDIT_DAYS` (365 días).

## Llamadas a los proveedores

`operations.provider_call` guarda una fila por cada intento de cada llamada a un proveedor: `provider` y `operation` (como `s3` y `head_object`), `status` (`completed` o `failed`) y `details` con la biblioteca, aquello a lo que se refería, el intento, `durationMs` y, en caso de fallo, una descripción breve, si era pasajero y el estado que respondió el proveedor. Es donde mirar cuando la API responde `502 provider_error`. Las filas se conservan `RETENTION_PROVIDER_CALL_DAYS` (30 días).

## Qué se conserva y durante cuánto tiempo

El `worker` borra, una vez cada `RETENTION_INTERVAL_MS` (una hora), lo que ha superado su retención, en lotes de 5000 filas:

| Datos | Variable | Valor predeterminado | Se cuenta desde |
|---|---|---|---|
| Trabajos completados, cancelados u omitidos | `RETENTION_FINISHED_JOB_DAYS` | 7 días | Su último cambio |
| Trabajos fallidos | `RETENTION_FAILED_JOB_DAYS` | 30 días | Su último cambio |
| Llamadas a los proveedores | `RETENTION_PROVIDER_CALL_DAYS` | 30 días | La llamada |
| Líneas de auditoría | `RETENTION_AUDIT_DAYS` | 365 días | La línea |
| Eventos publicados | `RETENTION_MESSAGE_DAYS` | 7 días | Cuando se escribieron; solo los publicados |
| Órdenes recibidas y ya tratadas, en la bandeja de entrada | `RETENTION_MESSAGE_DAYS` | 7 días | Cuando se recibieron |
| Métricas de la biblioteca de mensajería | `RETENTION_METRIC_DAYS` | 30 días | El registro |
| Marcas de archivos borrados | `RETENTION_DELETED_RECORD_DAYS` | 30 días | El borrado |
| Tareas | `RETENTION_TASK_DAYS` | 30 días | Su final |
| Permisos de lectura | `RETENTION_GRANT_DAYS` | 7 días | Su revocación, o su caducidad |
| Subidas pendientes | Ninguna | | Su caducidad |

Las bibliotecas, los archivos, las carpetas y los adjuntos se conservan hasta que se eliminan.

## Qué vigilar

| Señal | Dónde | Significado |
|---|---|---|
| `/health/ready` distinto de `200` | La API | La base de datos no responde |
| `failed` crece para un tipo | `GET /v1/operations/queue` | Hay trabajos que terminan en `FAILED`; cada uno publicó además `notification_generated` |
| `retrying` se mantiene alto | La cola | Un proveedor falla una y otra vez; véase `provider_calls` y el registro de llamadas a los proveedores |
| `oldest_pending_seconds` crece para `PROVIDER_NOTIFICATION`, `ISSUE_READ_GRANT` o `STORE_ATTACHMENT` | La cola | No hay ningún `worker` en marcha, o el `worker` no da abasto |
| `failed` crece en `provider_calls` | Métricas | Un proveedor rechaza las llamadas o no responde |
| Eventos pendientes en `resilientmq.outbox_events` | La base de datos | El `publisher` no está en marcha, o no llega a RabbitMQ |
| Mensajes en `ORDER_DEAD_LETTER_QUEUE` (`<ORDER_QUEUE>.dead` por defecto) | RabbitMQ | Órdenes que no se pudieron guardar tras `ORDER_MAX_ATTEMPTS` |
| `Rejected the message` o `Ignored the order` | Registro del `subscriber` | Un solicitante envía órdenes sin firmar, mal firmadas o que no siguen el contrato |
| Filas `401` y `403` en el registro de auditoría | La base de datos | Claves incorrectas, o intentos de adivinarlas |

### Alertas que conviene configurar

- `/health/ready` falla durante más de un minuto.
- Cualquier evento `notification_generated`, dirigido a las personas que operan el servicio.
- El `worker`, el `publisher` o el `subscriber` no están en marcha.
- Hay mensajes en la cola de mensajes fallidos de las órdenes.
- `provider_calls.failed` supera la proporción de `total` que usted elija.

## La cola de mensajes fallidos

Una orden que no se pudo guardar tras `ORDER_MAX_ATTEMPTS` entregas acaba en `ORDER_DEAD_LETTER_QUEUE` (`file-manager.orders.dead` por defecto). Ocurre cuando la base de datos no respondía mientras el `subscriber` la guardaba. Una vez corregida la causa, devuelva los mensajes a `ORDER_QUEUE` con las herramientas de RabbitMQ; la bandeja de entrada hace que una orden repetida no se ejecute dos veces. Las órdenes que no siguen su esquema, o que no superan las comprobaciones de las firmas, nunca van ahí: se confirman y se registran.
