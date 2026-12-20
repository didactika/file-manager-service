---
title: Leer un archivo
summary: Cómo leer el registro de un archivo y sus variantes, crear un permiso de lectura para una variante, leer el contenido con él, revocarlo, y qué significa cada respuesta.
order: 40
---

Leer un archivo son dos cosas: leer su registro, que el servicio responde desde su propia base de datos, y leer su contenido, que está en el proveedor y al que se llega mediante un *permiso de lectura*. Esta guía hace ambas. [Permisos](page:concepts/grants) explica cómo funcionan los permisos.

```bash
export FM=https://files.example.org
export AUTH="authorization: Bearer fmk_ingest.…"
```

## Leer el registro

```bash
curl -H "$AUTH" "$FM/v1/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e?include=renditions,attachments"
```

```json
{
  "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e",
  "library": { "provider": "bunny-stream", "external_id": "100001" },
  "folder": "courses/2026",
  "name": "Lesson 01",
  "media_type": "video/mp4",
  "size_bytes": 734003200,
  "status": "available",
  "metadata": { "unit": "01" },
  "sha256": null,
  "media": { "duration_seconds": 3605.2 },
  "bunny_stream": { "video_id": "6f6a1b2c-3c55-4a43-9d57-0d0f4a8e3d4e", "status": 4, "available_resolutions": ["240p", "720p"], "mp4_fallback": true },
  "created_at": "2026-12-11T08:58:00.000Z",
  "updated_at": "2026-12-11T09:00:00.000Z",
  "renditions": [
    { "key": "original", "kind": "original", "media_type": "video/mp4", "has_audio": true, "has_video": true, "size_bytes": 734003200 },
    { "key": "play_240p", "kind": "video", "media_type": "video/mp4", "has_audio": true, "has_video": true, "size_bytes": null },
    { "key": "play_720p", "kind": "video", "media_type": "video/mp4", "has_audio": true, "has_video": true, "size_bytes": null }
  ],
  "attachments": [
    { "kind": "caption", "key": "es-auto", "label": "Español (auto)", "language": "es", "origin": "generated", "sha256": "3f92e7c96a4e84bde28073ba683eeb359d577a8d07e0cc2f1326952424791776", "media_type": "text/vtt", "size_bytes": 48213, "updated_at": "2026-12-11T09:02:18.300Z" }
  ]
}
```

`include` admite `renditions`, `attachments` o ambos, separados por comas. Sin él, la respuesta no lleva ninguno de los dos y no cuesta ninguna llamada al proveedor. Con `renditions`, el servicio pregunta al proveedor en ese momento: las variantes no se guardan. El bloque `provider` es lo que muestre el módulo; aquí, el estado de Bunny (`4` significa codificado), sus resoluciones y si existen copias MP4.

| Módulo | Variantes |
|---|---|
| Cualquier almacén de objetos | Solo `original` |
| `bunny-stream` | `original`, más `play_<resolution>` por cada resolución cuando la biblioteca guarda copias MP4 |

La variante `original` indica que tiene audio cuando el tipo de medio empieza por `audio/` o `video/`, y vídeo cuando empieza por `video/`.

Para leer muchos registros a la vez, `POST /v1/files/batch/get` con hasta 500 `uuid`s; véase [Organizar archivos](page:guides/organise-files).

## Crear un permiso de lectura

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST \
  $FM/v1/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e/grants \
  -d '{ "rendition": "play_720p", "expires_in_seconds": 21600, "max_uses": 20 }'
```

| Campo | Valor predeterminado | Significado |
|---|---|---|
| `rendition` | `original` | La clave de una variante que tiene el archivo |
| `expires_in_seconds` | `READ_GRANT_MAX_SECONDS` | Cuánto tiempo funciona el permiso, al menos 60 segundos. Lo que supere `READ_GRANT_MAX_SECONDS` se recorta a ese valor |
| `max_uses` | `null`, sin límite | Cuántas lecturas permite, de 1 a 1,000,000 |

```json
{
  "uuid": "b1411949-95d0-42b9-a668-f39d675b0a9e",
  "file_uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e",
  "rendition": "play_720p",
  "url": "https://files.example.org/v1/content/l2ObDTyviJdVwMfE7qxNF0KI1PiZWx91X7ZySamEJu8",
  "expires_at": "2026-12-11T15:00:01.000Z",
  "max_uses": 20,
  "uses": 0
}
```

La respuesta es `201`. La `url` solo se muestra aquí: el servicio solo guarda la huella de su token. Guarde el `uuid` para revocar el permiso más adelante. El cuerpo puede ir vacío (`{}`) para el original, durante todo el tiempo que permita el despliegue y sin límite de usos.

El permiso necesita `grants:create`, y el archivo debe estar `available`; uno `pending_upload`, `processing`, `failed` o `expired` responde `409 file_not_available`. Una orden `issue_read_grant`, en cambio, espera a un archivo cuyo contenido todavía está llegando. Una variante que el archivo no tiene responde `404 not_found`.

## Leer el contenido

Entregue la `url` a quien deba leer el archivo. No necesita credencial:

```bash
curl -L -o lesson-01-720p.mp4 "https://files.example.org/v1/content/l2ObDTyviJdVwMfE7qxNF0KI1PiZWx91X7ZySamEJu8"
```

| Respuesta | Cuándo | Qué hace el lector |
|---|---|---|
| `302 Found` con `Location` | El módulo puede firmar una dirección: S3, Google Cloud Storage, Azure, Bunny Stream, y Bunny Storage con una pull zone y una clave de token | Sigue la dirección, válida durante `READ_URL_SECONDS` (cinco minutos); puede pedir rangos al proveedor |
| `200 OK` con el contenido | El módulo no puede firmar: disco local, WebDAV, Bunny Storage sin clave de token | Lee el flujo; `content-type` es el tipo de medio que da el proveedor, y `content-length` se fija cuando se conoce |

Cada `GET` de la dirección gasta un uso, tanto si redirige como si transmite. Un reproductor de vídeo que salta dentro de los cinco minutos de la dirección firmada no vuelve al servicio; pasados esos minutos, vuelve a pedir el permiso y gasta otro uso.

Una biblioteca de Bunny Stream necesita el ajuste `cdn_hostname` para cualquier lectura: sin él, la lectura responde `422 library_setting_missing`.

## Revocar un permiso

```bash
curl -H "$AUTH" -X DELETE $FM/v1/grants/b1411949-95d0-42b9-a668-f39d675b0a9e
```

La respuesta es `204`, y la dirección deja de funcionar en el acto. Una dirección firmada del proveedor entregada antes de la revocación sigue funcionando hasta su propia caducidad, como mucho `READ_URL_SECONDS` después.

## Leer a través del bus

Un servicio que trabaja a través del bus puede pedir un permiso con la orden `issue_read_grant` y recibirlo en `read_grant_issued`, con la dirección sellada para él. Ahí, `rendition` también puede ser `audio`, que elige la variante más ligera con audio que se pueda leer en ese momento. [Eventos y órdenes](page:guides/events-and-orders) muestra los mensajes.

## Cuando el permiso responde con un error

| Respuesta | `code` | Causa | Qué hacer |
|---|---|---|---|
| `404` | `grant_not_found` | Ningún permiso tiene este token, o se borró el archivo | Pida un permiso nuevo |
| `410` | `grant_gone`, `reason: expired` | Ha pasado `expires_at` | Pida un permiso nuevo |
| `410` | `grant_gone`, `reason: revoked` | Se revocó | Pida un permiso nuevo, si todavía se debe leer |
| `410` | `grant_gone`, `reason: exhausted` | Se leyó `max_uses` veces | Pida un permiso nuevo con más usos, o sin límite |
| `503` | `provider_unavailable` | El proveedor falló un momento; no se gastó ningún uso | Vuelva a intentarlo tras `Retry-After` |
| `422` | `library_setting_missing` | Una biblioteca de Bunny Stream sin `cdn_hostname` | Fije `cdn_hostname` en su bloque `bunny_stream`, con `PATCH /v1/libraries/{provider}/{external_id}` |
| `502` | `provider_error` | El proveedor no respondió mientras se firmaba o se transmitía | Vuelva a intentarlo |
| `429` | `rate_limited` | Demasiadas peticiones desde esta dirección | Espere y vuelva a intentarlo |

Cada uso, rechazado o no, se escribe en el registro de auditoría con el `uuid` del permiso.
