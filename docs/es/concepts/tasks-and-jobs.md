---
title: Tareas y trabajos
summary: El trabajo en segundo plano del servicio, las tareas que sigue un cliente y los trabajos que ejecuta el worker, cómo se reclaman, cuántos se ejecutan a la vez, cómo se reintentan las llamadas a los proveedores y los trabajos, y qué ocurre cuando falla un proveedor o se detiene un worker.
order: 60
---

Hay trabajo que no cabe dentro de una llamada HTTP: comprobar durante horas si ha llegado el contenido de un archivo, sincronizar una biblioteca de miles de archivos, borrar 5,000 archivos, responder a una orden del bus. El servicio hace ese trabajo en segundo plano. Dos palabras lo nombran:

- una *tarea* es lo que sigue un cliente: un trabajo largo que ha pedido, con un `uuid`, un estado y unos contadores, que se lee con `GET /v1/tasks/{uuid}`;
- un *trabajo* es una unidad de trabajo de la cola, que ejecuta un `worker`. Una tarea se lleva a cabo con uno o varios trabajos; la mayoría de los trabajos no pertenecen a ninguna tarea.

## Tareas

| `kind` | La inicia | La hace |
|---|---|---|
| `library_sync` | `POST /v1/libraries/{provider}/{external_id}/sync` | Un trabajo `LIBRARY_SYNC` y después un trabajo `LIBRARY_SYNC_PAGE` por cada página del proveedor |
| `batch_update` | `POST /v1/files/batch/update` con más de 100 archivos | Un trabajo `BATCH_UPDATE`, en bloques de 100 |
| `batch_delete` | `POST /v1/files/batch/delete` con más de 100 uuids | Un trabajo `BATCH_DELETE`, en bloques de 100 |

La llamada que inicia una tarea responde `202 Accepted` con la tarea:

```json
{
  "uuid": "84655405-73b4-40cc-8774-c8105ffd94ce",
  "kind": "library_sync",
  "status": "queued",
  "progress": { "total": null, "done": 0, "failed": 0 },
  "result": null,
  "created_at": "2026-12-11T08:30:00.000Z",
  "finished_at": null
}
```

| `status` | Significado |
|---|---|
| `queued` | Espera a un `worker` |
| `running` | Un `worker` la ha empezado |
| `completed` | Ha terminado; `outcome` indica cómo: `clean` (todo hecho), `partial` (algunos elementos sin hacer, `result` dice cuáles) o `withheld` (una sincronización retuvo sus eliminaciones); `result` contiene su resumen |
| `failed` | Se detuvo; `failure_reason` indica por qué: `retries_exhausted` (su trabajo agotó sus intentos), `library_removed`, `requester_revoked` (la clave que pidió un lote ya no funciona) o `scope_missing` (ya no tiene el ámbito que el lote necesita) |
| `cancelled` | Se detuvo antes de ejecutarse, por una decisión posterior |

`progress.total` es el número de elementos cuando se conoce de antemano (un lote), y `null` en una sincronización. `done` y `failed` crecen a medida que avanza el trabajo, parte a parte (una página, un bloque de 100): una parte hecha dos veces, porque su trabajo se reintentó, cuenta una sola vez y no se vuelve a hacer. En una sincronización, `result` contiene `created`, `updated` y `deleted`; en un lote, el recuento de cada resultado (`updated`, `deleted`, `not_found`, `rejected`). Todas las horas de una tarea (`created_at`, `started_at`, `finished_at`) son las de la base de datos.

Un lote guarda los ámbitos y las bibliotecas de quien lo pidió, y se ejecuta con ellos, no con todos los ámbitos: `files:write` para cambiar, `files:delete` para borrar. Al ejecutarse, el `worker` vuelve a leer el archivo de claves: una clave retirada, desactivada o caducada hace fallar la tarea, y el lote solo conserva las bibliotecas que la clave sigue teniendo. Un lote pedido con un token se ejecuta con el acceso que tenía el token.

Una tarea la puede leer la identidad que la inició, o cualquier identidad que vea todas las bibliotecas, con `files:read`. Una segunda sincronización de una biblioteca pedida mientras hay una `queued` o `running` responde con la que ya existe. Las tareas se conservan `RETENTION_TASK_DAYS` (30 días) después de terminar.

## Trabajos

| Trabajo | Qué hace | A la vez por `worker`, con `WORKER_CONCURRENCY=8` |
|---|---|---|
| `PROVIDER_NOTIFICATION` | Lee el estado del archivo que nombra un aviso del proveedor y lo aplica | El 40% de `WORKER_CONCURRENCY`: 3 |
| `UPLOAD_VERIFICATION` | Comprueba si ha llegado el contenido de un archivo nuevo | 30%: 2 |
| `LIBRARY_SYNC` | Inicia una sincronización: marca su tarea como `running` y pone en cola la primera página | 1 |
| `LIBRARY_SYNC_PAGE` | Una página de una sincronización, del mayor tamaño que lista el proveedor; pone en cola la siguiente | 20%: 2 |
| `BATCH_UPDATE`, `BATCH_DELETE` | Un lote grande, en bloques de 100 | 1 cada uno |
| `ISSUE_READ_GRANT` | Responde a la orden `issue_read_grant` | 20%: 2 |
| `STORE_ATTACHMENT` | Responde a la orden `store_attachment` | 20%: 2 |
| `READ_ATTACHMENT` | Responde a la orden `read_attachment` | 20%: 2 |
| `REVOKE_READ_GRANT` | Responde a la orden `revoke_read_grant` | 10%: 1 |
| `PROVIDER_ORPHAN_CLEANUP` | Elimina lo que un proveedor reservó para un archivo cuya creación no terminó; se pone en cola en cuanto el proveedor reserva, vence diez minutos después y se cancela cuando el archivo queda terminado | 10%: 1 |
| `PROVIDER_OBJECT_DELETION` | Elimina en su proveedor el contenido de un archivo borrado aquí cuando el proveedor no pudo eliminarlo en el acto; vence cinco minutos después del borrado, se cancela si la eliminación en la llamada funciona y se reintenta hasta que el proveedor la confirma | 10%: 1 |
| `RETENTION_CLEANUP` | Borra un tipo de registro antiguo, en lotes de 5,000 filas | 1 |

Cada parte se redondea y es como mínimo 1. Un `worker` llena cada tipo hasta su propio número y lo completa en cuanto termina uno, de modo que el trabajo pesado de un tipo nunca frena el trabajo ligero de otro.

### Cómo se reclaman los trabajos

La cola es la tabla `operations.process_queue` de PostgreSQL. Un `worker` reclama los trabajos vencidos con una sola sentencia que se salta las filas que tiene otro `worker`, de modo que varios workers nunca toman el mismo trabajo. Los trabajos se reclaman por *prioridad* y después por el momento en que vencieron: los trabajos de las órdenes tienen prioridad 50, todos los demás 100, y el valor más bajo va primero, porque un servicio espera la respuesta de una orden.

Un trabajo reclamado se mantiene bajo una *reserva* que el `worker` renueva mientras lo ejecuta. Si un `worker` muere, sus reservas dejan de renovarse y, cinco minutos después, otro `worker` recupera los trabajos. Un `worker` al que se le pide que se detenga da diez segundos a los trabajos en curso para terminar y devuelve el resto a la cola.

El mismo trabajo nunca se pone en cola dos veces mientras no ha terminado: una comprobación por archivo, un trabajo de aviso por archivo de una biblioteca, un trabajo por mensaje de orden, un inicio por sincronización, un trabajo por página.

Cuando la cola está vacía, un `worker` espera `WORKER_POLL_MIN_MS` (0.5 segundos) antes de volver a mirar, y duplica la espera cada vez que no encuentra nada, hasta `WORKER_POLL_MAX_MS` (5 segundos). Mientras está inactivo, también pone en cola los trabajos de retención una vez cada `RETENTION_INTERVAL_MS` (una hora).

## Cómo termina un trabajo

| Resultado | Cuándo | Gasta un intento | Qué sigue |
|---|---|---|---|
| Completado | El trabajo está hecho, o no había nada que hacer | Sí | El trabajo se conserva `RETENTION_FINISHED_JOB_DAYS` |
| Omitido | El trabajo ya no tiene sentido: se eliminó el archivo o la biblioteca | No | Se conserva como uno completado; el motivo figura en sus detalles |
| Todavía no | Una comprobación de subida encontró que el contenido todavía falta o se sigue preparando, o una orden de permiso encontró su archivo todavía no disponible | No | El trabajo vuelve a su propio ritmo; una comprobación de subida y una orden esperan tanto como `UPLOAD_VERIFICATION_MAX_HOURS` y una hora más, cualquier otro trabajo seis horas, y después falla |
| Reintento | Una llamada a un proveedor falló tras sus propios reintentos, un adjunto siguió cambiando mientras se escribía, o cualquier otro error | Sí | El trabajo vuelve tras una espera aleatoria: hasta 2 segundos después del primer intento, hasta 4 después del segundo, hasta 8 después del tercero, duplicándose cada vez |
| Fallido | Falló el intento que alcanza `WORKER_MAX_ATTEMPTS` (10 por defecto) | Sí | El trabajo termina en `FAILED` |

Con el valor predeterminado de diez intentos, las esperas entre ellos suben hasta 2, 4, 8 … 512 segundos, unos 17 minutos en total como máximo, de modo que un trabajo aguanta un proveedor que se reinicia o se actualiza.

Cuando un trabajo termina en `FAILED`, en la misma transacción:

- se publica `notification_generated`, con el tipo del trabajo, el `uuid` de su archivo o su tarea cuando lo tiene, `reason_code: retries_exhausted` y el número de intentos;
- su tarea, si la tiene, se cierra como `failed` con `failure_reason: retries_exhausted`;
- el trabajo de una orden publica la respuesta `read_grant_refused`, `attachment_refused`, `attachment_read_refused` o `read_grant_revocation_refused` con `retries_exhausted` (reintentable), salvo que la orden ya se hubiera respondido, para que su solicitante no espere para siempre.

## Llamadas a los proveedores

Toda llamada a un proveedor, desde la `api` o desde el `worker`, pasa por un único punto que:

- deja que se ejecuten a la vez como máximo `PROVIDER_MAX_CONCURRENCY` llamadas (8) por módulo de proveedor en cada proceso; las demás esperan su turno;
- abandona una llamada sobre algo (un estado, un listado, un borrado) tras `PROVIDER_TIMEOUT_MS` (30 segundos), en todos los módulos; las transferencias de contenido se detienen en cambio cuando no se mueve ningún byte en ningún sentido durante `PROVIDER_IDLE_TIMEOUT_MS` (dos minutos), mientras envían y mientras se lee su respuesta. Los módulos `s3`, `gcs` y `azure-blob` llaman a través de las bibliotecas cliente de sus proveedores, con los reintentos de esas bibliotecas desactivados; el servicio vigila sus transferencias byte a byte, destruye un flujo que deja de moverse y aborta su petición;
- detiene toda llamada que hace un trabajo del `worker` cuando el trabajo lleva `JOB_MAX_RUNTIME_MS` (15 minutos) en marcha, sea cual sea su tipo: la ejecución cuenta como un intento fallido y el trabajo se reintenta;
- repite una llamada que falló con un error pasajero, hasta `PROVIDER_MAX_ATTEMPTS` (4) intentos en total, con una espera aleatoria de alrededor de 0.25, 0.5, 1 … segundos, y de al menos un segundo tras un `429`;
- nunca repite una escritura de contenido, porque su flujo no se puede enviar dos veces;
- escribe cada intento en `operations.provider_call`: el módulo y la operación, la biblioteca, sobre qué era, el resultado, la duración y, en caso de fallo, una descripción breve y el estado del proveedor.

| Fallo | Es pasajero |
|---|---|
| Tiempo de espera agotado, conexión restablecida, rechazada o no resuelta | Sí |
| `408`, `425`, `429`, `5xx` | Sí |
| Cualquier otro `4xx` | No |

Una llamada que sigue fallando se convierte, en la API, en `503 provider_unavailable` con `Retry-After` cuando el fallo es pasajero, y en `502 provider_error` en los demás casos, sin el mensaje propio del proveedor, que puede contener direcciones o identificadores; un trabajo gasta un intento y lo vuelve a intentar más tarde.

## Cuando falla un proveedor

| Qué ocurre | Efecto |
|---|---|
| El proveedor está lento o caído durante un momento | Las llamadas se repiten; la API responde `503` solo cuando han fallado todos los intentos. Los trabajos se reintentan durante los minutos siguientes |
| El proveedor está caído durante mucho tiempo | Las llamadas a la API que lo necesitan responden `502 provider_error`; las lecturas de los registros propios del servicio siguen funcionando. Los trabajos gastan sus intentos y terminan en `FAILED` con `notification_generated` |
| El proveedor rechaza las credenciales | Cada llamada responde `502 provider_error`; el registro de llamadas a los proveedores muestra el estado. Vuelva a fijar las credenciales |
| El proveedor perdió un archivo que estaba disponible | La siguiente actualización, aviso o sincronización lo elimina y publica `file_deleted` |
| Bunny Stream no consigue codificar un vídeo | El archivo pasa a `failed` (`provider_processing_failed`) y se publica `file_failed`. Codifíquelo de nuevo en Bunny: el siguiente aviso, actualización o sincronización lo pasa a `available` |
| Una transferencia de contenido se atasca | Se aborta tras `PROVIDER_IDLE_TIMEOUT_MS` sin ningún byte, sea cual sea el módulo; una subida a través del servicio se puede volver a enviar |
| El proveedor falla mientras se borra un archivo | El archivo se borra aquí igualmente; un trabajo `PROVIDER_OBJECT_DELETION` elimina su contenido después y lanza `notification_generated` si el proveedor nunca lo hace |
| Un proceso se detiene entre la reserva en el proveedor y el archivo terminado | Un trabajo `PROVIDER_ORPHAN_CLEANUP` elimina lo que reservó el proveedor diez minutos después; la comprobación de la subida elimina el registro sin terminar |
