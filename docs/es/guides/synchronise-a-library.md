---
title: Sincronizar una biblioteca
summary: Cómo poner una biblioteca al día con su proveedor cuando se han creado, cambiado o borrado archivos allí fuera del servicio, qué adopta, actualiza y elimina una sincronización, cómo seguirla y qué evitar mientras se ejecuta.
order: 70
---

Lo que crea el servicio se registra a medida que se crea, así que una biblioteca que solo se usa a través del servicio nunca necesita una sincronización. Una *sincronización* sirve para los demás casos: un bucket que ya contenía archivos cuando se registró, o archivos añadidos, cambiados o borrados directamente en el proveedor. Se pide a través de la API y nunca se ejecuta por sí sola. Necesita `libraries:admin` y un módulo con `listing`, que tienen todos los módulos de esta versión.

```bash
export FM=https://files.example.org
export AUTH="authorization: Bearer fmk_admin.…"
```

## 1. Pedirla

```bash
curl -H "$AUTH" -X POST $FM/v1/libraries/s3/media-example/sync
```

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

La respuesta es `202` con una tarea. Si ya hay una sincronización de la biblioteca `queued` o `running`, la respuesta es esa, y no empieza nada nuevo.

## 2. Seguirla

```bash
curl -H "$AUTH" $FM/v1/tasks/84655405-73b4-40cc-8774-c8105ffd94ce
```

```json
{
  "uuid": "84655405-73b4-40cc-8774-c8105ffd94ce",
  "kind": "library_sync",
  "status": "completed",
  "progress": { "total": 1016, "done": 1016, "failed": 0 },
  "result": { "created": 12, "updated": 3, "deleted": 1 },
  "created_at": "2026-12-11T08:30:00.000Z",
  "finished_at": "2026-12-11T08:30:12.000Z"
}
```

`progress.done` crece en el número de objetos de cada página leída; `result` indica cuántos archivos se adoptaron (`created`), se pusieron al día (`updated`) y se eliminaron (`deleted`). Al final se publica `library_synchronised` con la biblioteca, el `uuid` de la tarea y esos recuentos. Leer la tarea necesita `files:read` y la identidad que la pidió, o una que vea todas las bibliotecas.

## Qué hace

El `worker` lee la biblioteca página a página, con la página más grande que lista el proveedor (1000 objetos en la mayoría de los módulos, 5000 en Azure), un trabajo por página y cada página en su propia transacción.

| Qué encuentra | Qué hace | Eventos |
|---|---|---|
| Un archivo que el servicio no conoce, y sin marca de borrado para él | Lo adopta: un registro nuevo con un `uuid` nuevo, `available` cuando el proveedor indica que está completo | `file_imported`, con el `status` del archivo |
| Un archivo que el servicio conoce | Aplica el estado que da ahora el proveedor: nombre, tamaño, duración, disponibilidad | Solo si hay una diferencia real: `file_available` o `file_updated` |
| Los adjuntos de un archivo conocido, cuando el proveedor los lista todos (`bunny-stream`) | Guarda los nuevos, actualiza la etiqueta y el idioma de los que cambiaron y elimina los que el proveedor ya no tiene. Un adjunto escrito después de leer la página no se toca | `attachment_stored`, `attachment_removed` |
| Un archivo borrado a través del servicio, todavía marcado | Lo deja fuera: un archivo borrado nunca vuelve | Ninguno |
| Al final, un archivo `available` creado antes de que empezara la sincronización que ninguna página ha listado | Lo elimina y deja una marca de borrado | `file_deleted` |
| Al final, un archivo `pending` que ninguna página ha listado | Lo conserva: su contenido todavía está llegando, por una subida o una copia | Ninguno |
| Al final de una sincronización programada, más archivos que eliminar que `LIBRARY_SYNC_MAX_DELETE_PERCENT` de los `available` | No elimina ninguno: es más probable un fallo del proveedor que una persona borrando. La tarea termina `completed` con `deletions_withheld`; pida una sincronización para eliminarlos | `notification_generated`, de tipo `library_sync_deletions_withheld` |

Adoptar una página no cuesta ninguna llamada adicional al proveedor: el listado ya lo dice todo. Una sincronización de una biblioteca en la que no ha cambiado nada solo publica `library_synchronised`.

Cómo se nombra un archivo adoptado:

| Módulo | `name` | `folder` | Adjuntos adoptados |
|---|---|---|---|
| Almacenes de objetos | La última parte de su clave | El resto de la clave, o ninguna en la raíz | Ninguno |
| `bunny-stream` | El título del vídeo | Ninguna | Sus subtítulos, como `caption/<language code>`, `generated` cuando el código termina en `-auto` |

Las claves bajo `.file-manager/`, las claves que terminan en `/` y las claves de adjuntos de la organización propia del servicio no se toman por archivos. El tipo de medio de un objeto viene del almacén, o de la extensión de su nombre cuando el almacén no lo da, y es `application/octet-stream` cuando ninguno de los dos lo indica. Los idiomas y los metadatos de un archivo adoptado empiezan vacíos.

## Sola, de forma programada

Con `LIBRARY_SYNC_INTERVAL_MINUTES` mayor que `0`, el `worker` sincroniza una vez por intervalo cada biblioteca cuyo proveedor lista sus archivos, para que lo que alguien cambia o borra a mano en el proveedor (un vídeo borrado o renombrado en Bunny, un subtítulo añadido o quitado) llegue al servicio y a quienes lo escuchan sin que nadie lo pida. Una biblioteca no se toca mientras tenga una sincronización en cola o en curso, ni hasta que haya pasado un intervalo desde que empezó la última, la pidiera quien la pidiera. Estas tareas las crea `scheduler`. Bunny Stream no avisa cuando se borra un vídeo, así que este es el camino por el que llegan esos borrados.

## Cuánto tarda

Un estudio sincronizó una biblioteca de 2000 archivos creados fuera del servicio, con el módulo de disco local en un portátil: la primera sincronización, que adoptó todos los archivos y publicó 4000 eventos, tardó 5.0 segundos; una segunda, sin ningún cambio, 1.4 segundos y un evento. Con un proveedor en la nube, cada página cuesta además el tiempo de una llamada de listado. [Rendimiento](page:studies/performance) describe la medición.

## Sincronizar un solo archivo

`POST /v1/files/{uuid}/refresh` lee un archivo en su proveedor en una sola llamada, sin pasar por la biblioteca; véase [Organizar archivos](page:guides/organise-files). Pone al día un archivo conocido; no adopta archivos nuevos.

## Qué puede fallar

| Qué ve | Causa | Qué hacer |
|---|---|---|
| `501 not_supported` | El módulo no tiene `listing` | No es el caso de ningún módulo de esta versión |
| `404 not_found` | La biblioteca no está registrada, o la credencial no puede verla | Compruebe el proveedor y el `external_id` de la dirección |
| La tarea termina en `failed` con `reason: retries_exhausted` | Una página falló en todos sus intentos, normalmente porque el proveedor no respondió | Consulte el registro de llamadas a los proveedores; vuelva a pedirla |
| La tarea termina en `failed` con `reason: the library was removed` | La biblioteca se eliminó mientras se ejecutaba | No hay nada que hacer |
| La tarea se queda en `queued` | No hay ningún `worker` en marcha, o el `worker` está ocupado con otras sincronizaciones: se ejecuta un inicio cada vez | Compruebe el `worker` y la cola |
| No se adoptan archivos que esperaba | Se borraron a través del servicio dentro de `RETENTION_DELETED_RECORD_DAYS` | Vuelva a subirlos a través del servicio |
