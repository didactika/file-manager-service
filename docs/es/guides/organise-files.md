---
title: Organizar archivos
summary: Cómo listar y filtrar los archivos de una biblioteca, recorrerlos por páginas, trabajar con carpetas, renombrar y mover archivos, fijar sus metadatos, cambiar, leer y borrar muchos archivos a la vez, seguir un lote como tarea, actualizar un archivo y borrarlo.
order: 50
---

Esta guía trata el trabajo diario sobre archivos que ya existen: encontrarlos, agruparlos en carpetas, cambiarlos y borrarlos, uno a uno o por miles. Leer necesita `files:read`; cambiar, `files:write`; borrar, `files:delete`.

```bash
export FM=https://files.example.org
export AUTH="authorization: Bearer fmk_ingest.…"
```

## Listar los archivos de una biblioteca

```bash
curl -H "$AUTH" "$FM/v1/libraries/s3/media-example/files?folder=courses/2026&media_type=video/*&limit=50"
```

```json
{
  "data": [
    { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "name": "lesson-01.mp4", "folder": "courses/2026", "status": "available", "…": "…" }
  ],
  "pagination": { "page": 1, "limit": 50, "total": 1, "totalPages": 1, "hasNext": false, "hasPrev": false },
  "_links": {
    "self": { "href": "https://files.example.org/v1/libraries/s3/media-example/files?folder=courses%2F2026&media_type=video%2F*&page=1&limit=50" },
    "first": { "href": "https://files.example.org/v1/libraries/s3/media-example/files?folder=courses%2F2026&media_type=video%2F*&page=1&limit=50" },
    "last": { "href": "https://files.example.org/v1/libraries/s3/media-example/files?folder=courses%2F2026&media_type=video%2F*&page=1&limit=50" }
  }
}
```

| Parámetro | Significado |
|---|---|
| `folder` | Solo los archivos que están directamente en esta carpeta |
| `status` | `pending_upload`, `processing`, `available`, `failed` o `expired` |
| `media_type` | Solo este tipo de medio; `video/*` abarca todos los subtipos |
| `uuid` | Solo estos archivos; repítalo o separe los uuid con comas, hasta 200 |
| `q` | Solo los archivos cuyo nombre contiene este texto, sin distinguir mayúsculas y minúsculas, o cuyo uuid o id en el proveedor (el id del vídeo en Bunny Stream) es este texto |
| `updated_since` | Solo los archivos cambiados en esta hora ISO 8601 o después, con su zona horaria |
| `include` | `renditions`, `attachments` o ambos, separados por comas |
| `page` | La página, desde 1; 1 por defecto |
| `limit` | Archivos por página, de 1 a 200; 50 por defecto |
| `cursor` | El `pagination.nextCursor` de la página anterior, para leer por cursor en lugar de por página |

Los filtros se combinan: un archivo debe cumplir todos los indicados. Un parámetro que el contrato no tiene responde `400 invalid_request`. Los archivos llegan de más reciente a más antiguo. La respuesta es HAL, como la escribe @didactika/prisma-autoread: `data`, `pagination` (`page`, `limit`, `total`, `totalPages`, `hasNext`, `hasPrev`) y `_links`. Siga `_links.next` hasta que desaparezca, o pida cualquier página con `page`; los enlaces conservan los filtros. Para leer sin saltarse ni repetir archivos mientras llegan otros nuevos, envíe `cursor` en lugar de `page` (vacío en la primera llamada): la respuesta trae `pagination.nextCursor` y un enlace `next` hasta la última página. Un cursor que no ha escrito el servicio, o `page` junto con `cursor`, responde `400`. Con `include=renditions` se pregunta al proveedor una vez por cada archivo de la página, así que use páginas pequeñas con él.

## Carpetas

Una carpeta es una ruta dentro de una biblioteca, como `courses/2026`. Existe cuando se ha creado o cuando contiene un archivo. Las carpetas viven en el servicio: en el proveedor no se mueve nada cuando un archivo cambia de carpeta.

```bash
curl -H "$AUTH" "$FM/v1/libraries/s3/media-example/folders"
```

```json
{
  "data": [{ "path": "courses/2026", "files": 42 }, { "path": "courses/2027", "files": 0 }],
  "pagination": { "page": 1, "limit": 50, "total": 2, "totalPages": 1, "hasNext": false, "hasPrev": false },
  "_links": {
    "self": { "href": "https://files.example.org/v1/libraries/s3/media-example/folders?page=1&limit=50" },
    "first": { "href": "https://files.example.org/v1/libraries/s3/media-example/folders?page=1&limit=50" },
    "last": { "href": "https://files.example.org/v1/libraries/s3/media-example/folders?page=1&limit=50" }
  }
}
```

`files` cuenta los archivos que están directamente en la carpeta. Las carpetas llegan ordenadas por ruta, en páginas HAL como los archivos, pedidas con `page` y `limit` (50 por defecto, hasta 200). Con `parent=courses`, solo llegan las carpetas que están directamente dentro de `courses`, como `courses/2026`, no `courses/2026/unit-01`. Cualquier otro parámetro responde `400 invalid_request`.

| Tarea | Llamada | Respuesta |
|---|---|---|
| Crear una carpeta | `POST …/folders` con `{ "path": "courses/2027" }` | `201` con la carpeta. Crear una que ya existe no es un error |
| Borrar una carpeta | `DELETE …/folders?path=courses/2027` | `204`. Sus subcarpetas se borran con ella. Una carpeta que todavía contiene archivos, directamente o por debajo, responde `409 folder_not_empty`; una que no existe, `404` |

Una ruta es relativa, con partes separadas por `/`, sin partes vacías, `.` o `..` y sin caracteres de control; una `/` final se elimina.

## Cambiar un archivo

```bash
curl -H "$AUTH" -H "content-type: application/json" -X PATCH $FM/v1/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e -d '{
  "folder": "courses/2027", "name": "Lesson 01 (2027)", "metadata": { "unit": "01" }
}'
```

| Campo | Efecto |
|---|---|
| `name` | Renombra el archivo en el servicio. En el proveedor no cambia nada |
| `folder` | Mueve el archivo a otra carpeta, que se crea si es nueva; `null` lo mueve a la raíz |
| `metadata` | Sustituye los metadatos enteros: como máximo 64 pares y 4 KiB |

Se necesita al menos un campo, y cualquier otro campo, entre ellos `languages`, responde `400 invalid_request`: un archivo no tiene idioma propio. La respuesta es el archivo tras el cambio, y se publica `file_updated` solo con los campos que han cambiado de verdad. Enviar los valores que el archivo ya tiene no cambia nada y no publica nada.

Los archivos no se pueden copiar ni mover de una biblioteca a otra: una biblioteca es un contenedor en un proveedor. Para tener un archivo en otra biblioteca, súbalo allí, o créelo allí con `source_url` cuando el módulo puede copiar.

## Muchos archivos a la vez

| Llamada | Cuerpo | Hasta |
|---|---|---|
| `POST /v1/files/batch/get` | `{ "uuids": […], "include": ["attachments"] }` | 500 archivos |
| `POST /v1/files/batch/update` | `{ "items": [{ "uuid": "…", "changes": { … } }] }` | 10,000 archivos |
| `POST /v1/files/batch/delete` | `{ "uuids": […] }` | 10,000 archivos |

La lectura responde `200` con `items`, los archivos encontrados, y `not_found`, los `uuid`s que no corresponden a nada que la credencial pueda ver.

Cambiar y borrar hasta 100 archivos se hace dentro de la llamada y responde `200` con un resultado por archivo:

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/files/batch/update -d '{
  "items": [
    { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "changes": { "folder": "courses/2027" } },
    { "uuid": "9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a", "changes": { "folder": "courses/2027" } }
  ]
}'
```

```json
{
  "results": [
    { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "status": "updated" },
    { "uuid": "9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a", "status": "not_found" }
  ]
}
```

Cada elemento de `batch/update` pone sus cambios dentro de `changes`, como arriba.

| `status` | Significado |
|---|---|
| `updated` | Cambiado, o sin nada que cambiar |
| `deleted` | Borrado, también en el proveedor |
| `not_found` | No existe ese archivo, o la credencial no puede verlo |
| `rejected` | El proveedor no consiguió borrarlo; `code` indica por qué, como `provider_error`. Los demás archivos de la misma biblioteca en esa llamada se rechazan con él |

Los borrados se agrupan por biblioteca, con una petición al módulo por biblioteca: el módulo de S3 borra hasta 1000 claves por llamada al almacén, y los demás módulos borran un objeto o un vídeo detrás de otro.

Más de 100 archivos se convierten en una *tarea*: la respuesta es `202` con la tarea, que el `worker` ejecuta en bloques de 100 con las bibliotecas de la credencial que la pidió.

```json
{
  "uuid": "84655405-73b4-40cc-8774-c8105ffd94ce",
  "kind": "batch_update",
  "status": "queued",
  "progress": { "total": 4200, "done": 0, "failed": 0 },
  "result": null,
  "created_at": "2026-12-11T08:30:00.000Z",
  "finished_at": null
}
```

Sígala con `GET /v1/tasks/{uuid}` hasta que `status` sea `completed` o `failed`. `done` cuenta los archivos cambiados o borrados, `failed` los demás, y `result` da al final el recuento de cada resultado:

```bash
curl -H "$AUTH" $FM/v1/tasks/84655405-73b4-40cc-8774-c8105ffd94ce
```

## Actualizar un archivo

```bash
curl -H "$AUTH" -X POST $FM/v1/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e/refresh
```

Una llamada al proveedor lee el estado del archivo y pone el registro al día, sin esperar a un aviso ni a una comprobación. Solo se publica `file_available`, `file_updated` o `file_deleted` cuando algo ha cambiado. Necesita `files:write`. Un archivo `available` que el proveedor ya no tiene se elimina, y la respuesta es `404`.

## Borrar un archivo

```bash
curl -H "$AUTH" -X DELETE $FM/v1/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e
```

La respuesta es `204`. El contenido y todos los adjuntos se borran en el proveedor, después el registro con sus permisos de lectura, y se publica `file_deleted`. Una marca impide durante `RETENTION_DELETED_RECORD_DAYS` que un aviso tardío o una sincronización traigan de vuelta el archivo. Si el proveedor falla, la respuesta es `502 provider_error` y el archivo se queda como estaba.

## Qué puede fallar

| Respuesta | Causa | Qué hacer |
|---|---|---|
| `400 invalid_request` | Un parámetro o un campo que el contrato no permite, un cursor que no es del servicio, un cambio vacío | `detail` nombra el problema |
| `404 not_found` | El archivo o la biblioteca no existe, o la credencial no puede verlo | Compruebe el `uuid` y las bibliotecas de la credencial |
| `409 folder_not_empty` | La carpeta todavía contiene archivos | Muévalos o bórrelos primero |
| `502 provider_error` | El proveedor falló durante una actualización o un borrado | Vuelva a intentarlo |
