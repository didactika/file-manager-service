---
title: Eventos
summary: Todos los eventos que publica el servicio y todas las órdenes que toma del bus, con su clave de enrutamiento, cuándo se envían, sus campos y un ejemplo.
order: 30
---

Esta página enumera todos los mensajes del servicio en el bus. El [documento AsyncAPI](asset:api/asyncapi.yaml) es el contrato. [Eventos y órdenes](page:guides/events-and-orders) muestra cómo usarlos.

## Convenciones

| Tema | Regla |
|---|---|
| Clave de enrutamiento | `<EVENT_NAMESPACE>.<name>`, `file-manager.<name>` por defecto, en el exchange de tipo topic `EVENT_EXCHANGE` (`events`). La propiedad AMQP `type` contiene el mismo valor |
| Propiedades | `message_id` es el `uuid` del mensaje; tipo de contenido `application/json`; persistente; cabeceras `type` y, cuando va firmado, `x-signature-key` y `x-signature` |
| Sobre | `uuid`, el identificador del mensaje, y `fired_at`, cuándo ocurrió, en ISO 8601 UTC con milisegundos, según el reloj del proceso que lo escribió. Después vienen los objetos del dominio, en snake_case |
| Biblioteca | `{ "provider", "external_id" }`: el módulo de su proveedor y lo que identifica la biblioteca allí, que son también su dirección en la API, `/v1/libraries/{provider}/{external_id}` |
| Referencia de archivo | `{ "uuid", "library" }` |
| Ficha de archivo | `uuid`, `library`, `folder`, `name`, `media_type`, `size_bytes`, `metadata` y, solo cuando el proveedor ya lo ha dicho de un audio o un vídeo, `media` con `duration_seconds` |
| Referencia de adjunto | `kind`, `key`, `language`, `origin` |
| Tamaño | Como máximo `EVENT_MAX_BYTES` (1 MiB) |
| Orden de llegada | No hay un orden pactado entre mensajes; compare `fired_at` |
| Contenido | Ningún mensaje lleva el contenido de un archivo o de un adjunto, una credencial ni una dirección de un proveedor |

## Resumen

| Clave de enrutamiento | Tipo | Se envía cuando |
|---|---|---|
| `file-manager.library_registered` | Evento | Se registra una biblioteca |
| `file-manager.library_updated` | Evento | Se renombra una biblioteca |
| `file-manager.library_removed` | Evento | Se elimina una biblioteca |
| `file-manager.file_created` | Evento | Se crea un archivo |
| `file-manager.file_imported` | Evento | Una sincronización encontró un archivo que ya estaba en el proveedor |
| `file-manager.file_available` | Evento | Su contenido se puede leer |
| `file-manager.file_updated` | Evento | Cambió su ficha |
| `file-manager.file_deleted` | Evento | Se borró |
| `file-manager.file_failed` | Evento | Su proveedor rechazó su contenido o desistió de él |
| `file-manager.file_expired` | Evento | Su contenido no llegó a tiempo |
| `file-manager.attachment_stored` | Evento | Se guardó un adjunto, o se completó un `store_attachment` |
| `file-manager.attachment_removed` | Evento | Se eliminó un adjunto |
| `file-manager.library_synchronised` | Evento | Terminó una sincronización |
| `file-manager.notification_generated` | Evento | Un trabajo terminó en `FAILED`, una sincronización retuvo sus eliminaciones, o una respuesta no se puede entregar |
| `file-manager.issue_read_grant` | Orden que toma | |
| `file-manager.read_grant_issued` | Evento, respuesta | Se emitió el permiso |
| `file-manager.revoke_read_grant` | Orden que toma | |
| `file-manager.read_grant_revoked` | Evento, respuesta | Se revocaron los permisos |
| `file-manager.read_grant_revocation_refused` | Evento, respuesta | No se revocó ninguno |
| `file-manager.read_grant_refused` | Evento, respuesta | No se emitió |
| `file-manager.store_attachment` | Orden que toma | |
| `file-manager.attachment_refused` | Evento, respuesta | No se guardó el adjunto |
| `file-manager.read_attachment` | Orden que toma | |
| `file-manager.attachment_read` | Evento, respuesta | El adjunto, con su contenido |
| `file-manager.attachment_read_refused` | Evento, respuesta | No se leyó |

## Eventos publicados

### `file-manager.library_registered`

Se registró una biblioteca. `library` lleva `provider`, `external_id`, `name` y `capabilities`; nunca credenciales, ni los ajustes del bloque del proveedor.

```json
{
  "uuid": "c6c5b378-fac2-4d82-b22b-c4fbf1069668",
  "fired_at": "2026-12-11T08:00:00.000Z",
  "library": {
    "provider": "bunny-stream",
    "external_id": "100001",
    "name": "Example library",
    "capabilities": ["direct_upload", "resumable_upload", "signed_urls", "renditions", "attachments", "webhooks", "copy_from_url", "listing"]
  }
}
```

### `file-manager.library_updated`

Se renombró una biblioteca. `changes` contiene solo lo que cambió; en esta versión, `name`. Un cambio de ajustes no publica nada.

```json
{
  "uuid": "0723d178-1304-4a76-a9cf-140038e15d7a",
  "fired_at": "2026-12-11T08:05:00.000Z",
  "library": { "provider": "bunny-stream", "external_id": "100001" },
  "changes": { "name": "Example library 2026" }
}
```

### `file-manager.library_removed`

Se eliminó una biblioteca del servicio. No se publica ningún `file_deleted` por sus archivos; su contenido se queda en el proveedor.

```json
{
  "uuid": "20f361d6-d3f9-4fdf-a5dd-ea094708f9ca",
  "fired_at": "2026-12-11T18:00:00.000Z",
  "library": { "provider": "bunny-stream", "external_id": "100001" }
}
```

### `file-manager.file_created`

Un archivo existe y su contenido no ha llegado: se creó a través de la API. `file` es la ficha. Un archivo encontrado por una sincronización publica `file_imported` en su lugar.

```json
{
  "uuid": "0d9c119e-d470-4f89-9157-85fbc527ba70",
  "fired_at": "2026-12-11T08:58:00.000Z",
  "file": {
    "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e",
    "library": { "provider": "bunny-stream", "external_id": "100001" },
    "folder": "courses/2026",
    "name": "Lesson 01",
    "media_type": "video/mp4",
    "size_bytes": null,
    "metadata": { "unit": "01" }
  }
}
```

### `file-manager.file_imported`

Una sincronización encontró un archivo que ya estaba en el proveedor, y el servicio ahora lo conoce. Se publica en lugar de `file_created` y `file_available`, para que quien actúa sobre archivos nuevos no tome por nuevo un catálogo entero. Un archivo importado como `pending_upload` o `processing` publica `file_available` más adelante, cuando su contenido está listo, o `file_failed` o `file_expired`.

| Campo | Significado |
|---|---|
| `file` | La ficha, con `status`: `pending_upload`, `processing`, `available` o `failed` |
| `renditions` | Hasta 16, tal como las listó el proveedor; vacío salvo que el archivo esté `available` |
| `attachments` | Las referencias de los adjuntos del archivo |

```json
{
  "uuid": "5e0c1d7a-9b42-4c3e-8f61-2a7d9c0b4e15",
  "fired_at": "2026-12-11T09:00:00.000Z",
  "file": {
    "uuid": "7c1e2f3a-4b5d-4e6f-8a9b-0c1d2e3f4a5b",
    "library": { "provider": "local", "external_id": "example-documents" },
    "folder": "handbooks",
    "name": "handbook.pdf",
    "media_type": "application/pdf",
    "size_bytes": 482113,
    "metadata": {},
    "status": "available"
  },
  "renditions": [{ "key": "original", "kind": "original", "has_audio": false, "has_video": false, "size_bytes": 482113 }],
  "attachments": []
}
```

### `file-manager.file_available`

El contenido está en el proveedor y se puede leer. Llega después de la subida a través del servicio, un aviso firmado, la comprobación del `worker`, una actualización o una sincronización, también para un archivo `failed` que el proveedor había desistido de preparar y ha preparado después; el estado siempre se lee antes del proveedor.

| Campo | Significado |
|---|---|
| `file` | La ficha |
| `renditions` | Hasta 16: `key`, `kind`, `has_audio`, `has_video`, `size_bytes`, leídas del proveedor al publicar |
| `attachments` | Las referencias de los adjuntos del archivo |

```json
{
  "uuid": "cfd7bea1-3949-4e02-915b-ff5bfaf0a869",
  "fired_at": "2026-12-11T09:00:00.000Z",
  "file": {
    "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e",
    "library": { "provider": "bunny-stream", "external_id": "100001" },
    "folder": "courses/2026",
    "name": "Lesson 01",
    "media_type": "video/mp4",
    "size_bytes": 734003200,
    "metadata": { "unit": "01" },
    "media": { "duration_seconds": 3605.2 }
  },
  "renditions": [
    { "key": "original", "kind": "original", "has_audio": true, "has_video": true, "size_bytes": 734003200 },
    { "key": "play_240p", "kind": "video", "has_audio": true, "has_video": true, "size_bytes": null }
  ],
  "attachments": [{ "kind": "thumbnail", "key": "default", "language": null, "origin": "generated" }]
}
```

### `file-manager.file_updated`

Cambió algo de la ficha: `name`, `folder` o `metadata` a través de la API, o `size_bytes` o `media` desde el proveedor para un archivo disponible. `changes` contiene solo esos campos, cada uno con su nuevo valor completo.

```json
{
  "uuid": "39ce9dbf-6d13-474d-b733-92aaec49cf44",
  "fired_at": "2026-12-11T09:00:40.200Z",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "library": { "provider": "bunny-stream", "external_id": "100001" } },
  "changes": { "size_bytes": 734003200, "media": { "duration_seconds": 3605.2 } }
}
```

### `file-manager.file_deleted`

Se borró el archivo, también en el proveedor: a través de la API, en un lote o porque el proveedor ya no lo tiene.

```json
{
  "uuid": "c9c0ccbc-efa4-4964-8a38-2834ab2f90b8",
  "fired_at": "2026-12-11T09:03:09.000Z",
  "file": { "uuid": "287c8838-4a49-47bc-9ac3-f7ef3efdd169", "library": { "provider": "bunny-stream", "external_id": "100001" } }
}
```

### `file-manager.file_failed`

El proveedor rechazó el contenido del archivo o desistió de prepararlo. Se publica una vez; el servicio no lo vuelve a intentar. Un archivo con `provider_processing_failed` publica `file_available` más tarde si su proveedor lo prepara al final, como un vídeo codificado de nuevo; uno con `upload_rejected` no lo hace nunca. `failure.reason_code` es `provider_processing_failed` o `upload_rejected`.

```json
{
  "uuid": "2f4a6c8e-0b1d-4e3f-a5b7-c9d1e3f5a7b9",
  "fired_at": "2026-12-11T09:20:00.000Z",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "library": { "provider": "bunny-stream", "external_id": "100001" }, "folder": "courses/2026", "name": "Lesson 01", "media_type": "video/mp4", "size_bytes": 734003200, "metadata": { "unit": "01" } },
  "failure": { "reason_code": "provider_processing_failed", "message": "The provider could not prepare the content." }
}
```

### `file-manager.file_expired`

El contenido del archivo no llegó antes de su `expires_at`, `UPLOAD_VERIFICATION_MAX_HOURS` después de su creación. Se publica una vez; se eliminó lo que el proveedor había reservado.

```json
{
  "uuid": "8b0d2f4a-6c8e-4a1b-9d3f-5a7c9e1b3d5f",
  "fired_at": "2026-12-13T09:00:05.000Z",
  "file": { "uuid": "3f2e1d0c-9b8a-4c7d-8e6f-5a4b3c2d1e0f", "library": { "provider": "bunny-stream", "external_id": "100001" } },
  "expired_at": "2026-12-13T08:58:00.000Z"
}
```

### `file-manager.attachment_stored`

Se guardó o se sustituyó un adjunto. A través de la API, solo se publica cuando cambiaron su huella, su origen o su idioma. Como respuesta a `store_attachment` se publica siempre, lleva `request` y `requester`, y su `uuid` se deriva del `uuid` de la orden.

| Campo | Significado |
|---|---|
| `file` | La referencia del archivo |
| `attachment` | `kind`, `key`, `language`, `origin`, `sha256` |
| `request`, `requester` | Solo cuando responde a una orden: `{ "uuid", "reference" }` y el espacio de nombres del solicitante |

```json
{
  "uuid": "56c5b9a4-8c35-43b5-8a1d-a3a8a3a0135a",
  "fired_at": "2026-12-11T09:02:18.300Z",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "library": { "provider": "bunny-stream", "external_id": "100001" } },
  "attachment": { "kind": "caption", "key": "es-auto", "language": "es", "origin": "generated", "sha256": "3f92e7c96a4e84bde28073ba683eeb359d577a8d07e0cc2f1326952424791776" }
}
```

### `file-manager.attachment_removed`

Se eliminó un adjunto. `attachment` es la referencia.

```json
{
  "uuid": "53334719-ab8b-4344-a3b6-2f7027cd6632",
  "fired_at": "2026-12-11T10:15:00.000Z",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "library": { "provider": "bunny-stream", "external_id": "100001" } },
  "attachment": { "kind": "caption", "key": "en-auto", "language": "en", "origin": "generated" }
}
```

### `file-manager.library_synchronised`

Terminó una sincronización, pedida a través de la API o iniciada por el programador. Los eventos de cada archivo que realmente era distinto se publican por separado. `task.outcome` es `clean`, `partial` o `withheld`, como dice la tarea.

```json
{
  "uuid": "75eabd12-3279-43ee-86c8-91d2220be298",
  "fired_at": "2026-12-11T08:30:12.000Z",
  "library": { "provider": "bunny-stream", "external_id": "100001" },
  "task": { "uuid": "84655405-73b4-40cc-8774-c8105ffd94ce", "outcome": "clean" },
  "counts": { "created": 12, "updated": 3, "deleted": 1 }
}
```

### `file-manager.notification_generated`

Algo que un operador tiene que revisar. Tres tipos: `file_manager_job_failed`, un trabajo en segundo plano terminó en `FAILED` tras su último intento; `library_sync_deletions_withheld` (`details_version` 2), una sincronización retuvo la eliminación de los archivos no listados, con `reason` `empty_listing`, `over_percent` o `confirmations_exhausted`, `files_not_listed`, `files`, `max_delete_percent` y `max_confirmations`; `order_answer_undeliverable`, el broker devolvió una respuesta a una orden `OUTBOX_ANSWER_ALERT_ATTEMPTS` veces porque ninguna cola la recoge, con `answer_uuid`, `answer_type`, `attempts` y `error`. Los campos de abajo son los del primer tipo.

| Campo | Significado |
|---|---|
| `notification.kind` | `file_manager_job_failed` |
| `notification.severity` | `error` |
| `notification.details_version` | `1` |
| `notification.details` | `job_type`; `file_uuid` o `task_uuid` cuando el trabajo lo tiene; `reason_code` (`retries_exhausted`); `attempts` |

```json
{
  "uuid": "d7e68b43-ff07-4470-8a5d-d7d27d27bf84",
  "fired_at": "2026-12-11T09:40:02.000Z",
  "notification": {
    "kind": "file_manager_job_failed",
    "severity": "error",
    "details_version": 1,
    "details": { "job_type": "PROVIDER_NOTIFICATION", "reason_code": "retries_exhausted", "attempts": 10 }
  }
}
```

## Órdenes que toma

Las órdenes se leen de `ORDER_QUEUE` (`file-manager.orders`). Cada una indica:

| Campo | Obligatorio | Significado |
|---|---|---|
| `uuid`, `fired_at` | Sí | El sobre. Una respuesta por `uuid` |
| `request.uuid` | Sí | Lo elige el solicitante; se devuelve en la respuesta |
| `request.reference` | No | Texto del solicitante, como máximo 200 caracteres, que se devuelve sin cambios |
| `requester` | Sí | El `EVENT_NAMESPACE` del solicitante: letras minúsculas, dígitos, `.`, `_` y `-`, como máximo 64 caracteres |
| `file.uuid` | Sí, salvo en `revoke_read_grant` | El archivo |

Una orden que no sigue su esquema se confirma, se registra y se responde en el acto con su rechazo e `invalid_order`, cuando todavía nombra `uuid`, `request.uuid`, `requester` y `file.uuid` (solo los tres primeros en `revoke_read_grant`); un `store_attachment` cuyo único fallo está en su `attachment` se rechaza con `invalid_attachment`. Una orden que no nombra nada de eso no se puede responder y solo se registra. Las órdenes de un solicitante solo alcanzan las bibliotecas que le da `ORDER_REQUESTER_LIBRARIES`: un archivo de otra biblioteca es `file_not_found`.

### `file-manager.issue_read_grant`

Emitir un permiso de lectura del archivo para el solicitante.

| Campo | Obligatorio | Significado |
|---|---|---|
| `rendition` | Sí | `original`, la clave de una variante, o `audio`: la variante más ligera con audio que se pueda leer en ese momento. De 1 a 120 caracteres |
| `expires_in_seconds` | No | Al menos 60; como máximo, y por defecto, `READ_GRANT_MAX_SECONDS` |
| `max_uses` | No | De 1 a 1,000,000, o `null` para no poner límite |

```json
{
  "uuid": "eb9814cc-5a18-4180-be7e-20e3b9431280",
  "fired_at": "2026-12-11T09:06:00.000Z",
  "request": { "uuid": "fb17732c-6ae7-482b-a96d-6ceee33c4ead" },
  "requester": "reports",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e" },
  "rendition": "original"
}
```

Se responde con `read_grant_issued` o `read_grant_refused`.

### `file-manager.revoke_read_grant`

Revoca permisos de lectura que se emitieron al solicitante, cuando ya no los necesita.

| Campo | Obligatorio | Significado |
|---|---|---|
| `grant.uuid` o `grants[].uuid` | Uno de los dos | Un permiso, o de 1 a 100, tal como los dio `read_grant_issued` |

```json
{
  "uuid": "1f6b2c8d-4e3a-4b5c-9d7e-0a1b2c3d4e5f",
  "fired_at": "2026-12-11T11:30:00.000Z",
  "request": { "uuid": "7c2e9a4b-1d3f-4e5a-8b6c-9d0e1f2a3b4c", "reference": "unit-01" },
  "requester": "example-requester",
  "grants": [{ "uuid": "16f551b8-fd40-4468-b1b8-5e6febafb31f" }, { "uuid": "0603c21c-3f34-46c8-9f74-83acad2f4bf7" }]
}
```

Solo se revocan los permisos que emitió un `issue_read_grant` del mismo `requester`, firmado con la misma clave (o sin firmar cuando aquel lo estaba), de archivos de las bibliotecas que `ORDER_REQUESTER_LIBRARIES` da al solicitante. Cualquier otro permiso, uno creado por la API o uno que ya no existe, no se encuentra. Un permiso ya revocado conserva el instante de su primera revocación. Se responde con `read_grant_revoked` o `read_grant_revocation_refused`.

### `file-manager.store_attachment`

Guardar un adjunto del archivo para el solicitante.

| Campo | Obligatorio | Significado |
|---|---|---|
| `attachment` | Sí | `kind`, `key`, `media_type` y `content` obligatorios; `label`, `language`, `origin`, `encoding` opcionales; ningún otro campo. Como máximo 5 MiB una vez decodificado |
| `replace` | Sí | `always`, `generated_only` o `never` |

```json
{
  "uuid": "07e315f2-fbd6-4360-b627-c2db5f28989b",
  "fired_at": "2026-12-11T09:40:00.000Z",
  "request": { "uuid": "a4e7a105-71e8-43a5-a683-46692e4926fd", "reference": "unit-01" },
  "requester": "example-requester",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e" },
  "attachment": {
    "kind": "caption", "key": "es-auto", "label": "Español (auto)", "language": "es", "origin": "generated",
    "media_type": "text/vtt", "content": "WEBVTT\n\n00:00.000 --> 00:02.500\nBienvenidos al curso.\n", "encoding": "utf-8"
  },
  "replace": "generated_only"
}
```

Se responde con `attachment_stored` o `attachment_refused`.

### `file-manager.read_attachment`

Leer un adjunto del archivo para quien lo pide, con su contenido en la respuesta.

| Campo | Obligatorio | Significado |
|---|---|---|
| `attachment.kind` | Sí | El tipo del adjunto |
| `attachment.key` o `attachment.language` | Uno de los dos | El adjunto exacto, o el que está en ese idioma: primero la misma etiqueta, sin distinguir mayúsculas, y después la misma subetiqueta principal (`es` encuentra `es-MX`); si coinciden varios, el primero por clave |
| `attachment.origin` | No | `manual` o `generated`: solo coinciden los adjuntos de ese origen |

```json
{
  "uuid": "9a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d",
  "fired_at": "2026-12-11T09:50:00.000Z",
  "request": { "uuid": "0b1c2d3e-4f5a-4b6c-9d7e-8f9a0b1c2d3e", "reference": "unit-01" },
  "requester": "example-requester",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e" },
  "attachment": { "kind": "caption", "language": "es", "origin": "manual" }
}
```

Se responde con `attachment_read` o `attachment_read_refused`. El contenido viaja en la respuesta, así que debe ser texto UTF-8 de 1 MiB como mucho, y la respuesta entera debe caber en `EVENT_MAX_BYTES`.

## Respuestas

Cada respuesta lleva `request` (`uuid` y `reference`, `null` cuando la orden no lo tenía) y `requester` tal como los dio la orden, y `file.uuid` (salvo las respuestas a `revoke_read_grant`, que nombran permisos). Su `uuid` se deriva del `uuid` de la orden, así que una orden se responde una vez por muchas veces que se entregue o se ejecute su trabajo; el servicio guarda que la respondió en `operations.order_answer`, más allá de la vida del mensaje. Una respuesta lleva la cabecera `x-file-manager-answer: true`: el publicador la conserva mientras ninguna cola la recoge, reintentando cada `OUTBOX_ORDER_RETRY_MS`, y nunca la da por publicada como un hecho que nadie escucha.

### `file-manager.read_grant_issued`

| Campo | Significado |
|---|---|
| `grant.uuid` | El permiso, derivado de la orden |
| `grant.rendition` | La variante que lee; para `audio`, la clave de la elegida |
| `grant.url` | La dirección, o `sealed:v1:<fingerprint>:<data>` sellada para el solicitante |
| `grant.expires_at` | Cuándo deja de funcionar |
| `grant.max_uses` | Usos permitidos, o `null` |

```json
{
  "uuid": "bf3944b0-22c8-4fbb-ad7f-d33ed8a6ec23",
  "fired_at": "2026-12-11T09:06:00.800Z",
  "request": { "uuid": "fb17732c-6ae7-482b-a96d-6ceee33c4ead", "reference": null },
  "requester": "reports",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e" },
  "grant": {
    "uuid": "0603c21c-3f34-46c8-9f74-83acad2f4bf7",
    "rendition": "original",
    "url": "https://files.example.org/v1/content/MCglYedKFDR6HWzB_4fzQEGNmg4exk3BSjrpsCkLrLU",
    "expires_at": "2026-12-12T09:06:00.800Z",
    "max_uses": null
  }
}
```

### `file-manager.read_grant_refused`

`failure` contiene `reason_code`, `message` (para las personas) y `retryable`.

| `reason_code` | Reintentable |
|---|---|
| `file_not_found` | No |
| `file_not_available` | Sí |
| `no_audio` | No |
| `rendition_not_found` | No |
| `retries_exhausted` | Sí |

```json
{
  "uuid": "3b1f6d2a-8c4e-4f7a-9b2d-5e6f7a8b9c0d",
  "fired_at": "2026-12-11T09:05:01.000Z",
  "request": { "uuid": "a4e7a105-71e8-43a5-a683-46692e4926fd", "reference": "unit-01" },
  "requester": "example-requester",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e" },
  "failure": { "reason_code": "file_not_available", "message": "The content of the file has not arrived yet.", "retryable": true }
}
```

### `file-manager.read_grant_revoked`

| Campo | Significado |
|---|---|
| `grants[].uuid` | Un permiso revocado, por esta orden o antes |
| `grants[].revoked_at` | Cuándo se revocó por primera vez, según el reloj de la base de datos |
| `not_found` | Los permisos nombrados que no se revocaron: no son del solicitante, o ya no existen |

Enlazar una cola a esta respuesta, o a `file-manager.read_grant_revocation_refused`, es opcional: una que ninguna cola recoge cuenta como publicada.

```json
{
  "uuid": "3b8d4e0f-6a5c-4d7e-9f0a-2c3d4e5f6071",
  "fired_at": "2026-12-11T11:30:00.400Z",
  "request": { "uuid": "7c2e9a4b-1d3f-4e5a-8b6c-9d0e1f2a3b4c", "reference": "unit-01" },
  "requester": "example-requester",
  "grants": [{ "uuid": "16f551b8-fd40-4468-b1b8-5e6febafb31f", "revoked_at": "2026-12-11T11:30:00.350Z" }],
  "not_found": ["0603c21c-3f34-46c8-9f74-83acad2f4bf7"]
}
```

### `file-manager.read_grant_revocation_refused`

`grants` lista los permisos nombrados, en la medida en que se pudieron leer; `failure` como arriba.

| `reason_code` | Reintentable | Significado |
|---|---|---|
| `grant_not_found` | No | Ninguno de los permisos nombrados se emitió al solicitante, o ya no existen |
| `invalid_order` | No | La orden no sigue su esquema, por ejemplo nombra `grant` y `grants` |
| `retries_exhausted` | Sí | La orden falló en todos los intentos |

```json
{
  "uuid": "4c9e5f1a-7b6d-4e8f-a01b-3d4e5f607182",
  "fired_at": "2026-12-11T11:32:00.300Z",
  "request": { "uuid": "9e4a1c6d-3f5b-4a7c-8d8e-1f2a3b4c5d6e", "reference": null },
  "requester": "example-requester",
  "grants": [{ "uuid": "5d0f6a2b-8c7e-4f90-b12c-4e5f60718293" }],
  "failure": { "reason_code": "grant_not_found", "message": "No grant named was issued to the requester.", "retryable": false }
}
```

### `file-manager.attachment_refused`

`attachment` contiene `kind` y `key`; `failure`, como en el caso anterior.

| `reason_code` | Reintentable |
|---|---|
| `manual_exists` | No |
| `exists` | No |
| `superseded` | No |
| `file_not_found` | No |
| `invalid_attachment` | No |
| `retries_exhausted` | Sí |

```json
{
  "uuid": "5d7e9f1a-3b5c-4d7e-8f9a-1b3c5d7e9f1a",
  "fired_at": "2026-12-11T09:40:01.000Z",
  "request": { "uuid": "a4e7a105-71e8-43a5-a683-46692e4926fd", "reference": "unit-01" },
  "requester": "example-requester",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e" },
  "attachment": { "kind": "caption", "key": "es-auto" },
  "failure": { "reason_code": "exists", "message": "The attachment already exists.", "retryable": false }
}
```

`attachment_stored`, la otra respuesta a `store_attachment`, se describe más arriba.

### `file-manager.attachment_read`

`attachment` es la ficha completa del adjunto leído; `content`, su contenido como texto.

```json
{
  "uuid": "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f",
  "fired_at": "2026-12-11T09:50:01.000Z",
  "request": { "uuid": "0b1c2d3e-4f5a-4b6c-9d7e-8f9a0b1c2d3e", "reference": "unit-01" },
  "requester": "example-requester",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e" },
  "attachment": { "kind": "caption", "key": "es", "label": "Español", "language": "es", "origin": "manual", "content_state": "known", "sha256": "5f2b8c1d9e4a7f3b6c0d2e8a1f4b7c9d3e6a0f2b5c8d1e4a7f0b3c6d9e2a5f8b", "media_type": "text/vtt", "size_bytes": 64 },
  "content": "WEBVTT\n\n00:00.000 --> 00:02.500\nBienvenidos al curso.\n"
}
```

### `file-manager.attachment_read_refused`

`attachment` es lo que nombraba la orden; `failure`, como arriba.

| `reason_code` | Reintentable |
|---|---|
| `attachment_not_found` | No |
| `attachment_too_large` | No |
| `attachment_not_text` | No |
| `file_not_found` | No |
| `retries_exhausted` | Sí |

```json
{
  "uuid": "2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a",
  "fired_at": "2026-12-11T09:50:01.000Z",
  "request": { "uuid": "0b1c2d3e-4f5a-4b6c-9d7e-8f9a0b1c2d3e", "reference": "unit-01" },
  "requester": "example-requester",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e" },
  "attachment": { "kind": "caption", "language": "es", "origin": "manual" },
  "failure": { "reason_code": "attachment_not_found", "message": "The file has no manual attachment of the kind caption in the language es.", "retryable": false }
}
```
