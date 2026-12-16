---
title: Primera solicitud
summary: Desde cero hasta un archivo guardado y leído de vuelta, con curl, en el módulo de disco local de una instalación con Docker Compose.
order: 30
---

Esta página lleva una instalación en marcha desde cero hasta un archivo guardado y leído de vuelta. Usa el módulo de disco local, que no necesita cuenta en ningún proveedor, así que cada paso funciona en la instalación con Docker Compose de [Instalación](page:getting-started/installation). Las mismas llamadas funcionan con cualquier otro proveedor una vez registrada su biblioteca; [Registrar una biblioteca](page:guides/register-a-library) muestra cómo.

Todos los ejemplos usan valores inventados. Antes de nada, defina dos variables en su shell:

```bash
export FM=http://localhost:3000
export AUTH="authorization: Bearer fmk_admin.…"
```

## 1. Tener una clave

La clave necesita `libraries:admin` para registrar una biblioteca, `files:write` y `files:read` para el archivo y `grants:create` para el permiso de lectura. La clave `admin` de la instalación los tiene todos, y su entrada en el archivo de claves tiene `"libraries": "*"`.

Compruébela:

```bash
curl -H "$AUTH" $FM/v1/providers
```

```json
{
  "data": [
    {
      "provider": "local",
      "title": "Local disk",
      "block": "local",
      "capabilities": ["attachments", "batch_delete", "listing"],
      "library": {
        "identifier": "directory",
        "schema": {
          "type": "object",
          "properties": {
            "directory": { "type": "string", "minLength": 1, "maxLength": 255, "pattern": "^[^\\s/\\\\]+$" },
            "prefix": { "type": "string", "maxLength": 255 }
          },
          "required": ["directory"],
          "additionalProperties": false
        }
      },
      "file": { "identifier": "path" },
      "credentials": []
    }
  ],
  "pagination": { "page": 1, "limit": 50, "total": 1, "totalPages": 1, "hasNext": false, "hasPrev": false },
  "_links": {
    "self": { "href": "http://localhost:3000/v1/providers?page=1&limit=50" },
    "first": { "href": "http://localhost:3000/v1/providers?page=1&limit=50" },
    "last": { "href": "http://localhost:3000/v1/providers?page=1&limit=50" }
  }
}
```

La respuesta es una página con todos los módulos activados en `PROVIDERS`, ordenados por nombre; la de arriba está abreviada al módulo local. Cada módulo dice el nombre de su bloque, el campo que indica dónde está una biblioteca en el proveedor (aquí, `directory`) y el JSON Schema de ese bloque: aquello con lo que se registra una biblioteca suya en el paso siguiente. El módulo local no tiene credenciales ni `direct_upload`: su contenido pasa por el servicio.

## 2. Registrar una biblioteca

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/libraries/local -d '{
  "name": "Media",
  "local": { "directory": "media" }
}'
```

```json
{
  "provider": "local",
  "external_id": "media",
  "name": "Media",
  "local": { "directory": "media" },
  "capabilities": ["attachments", "batch_delete", "listing"],
  "credentials": { "fields": [] },
  "created_at": "2026-12-11T08:00:00.000Z",
  "updated_at": "2026-12-11T08:00:00.000Z"
}
```

La respuesta es `201 Created`. El proveedor va en la dirección, y `local` es su bloque: `directory` es un directorio `media` bajo `LOCAL_STORAGE_ROOT`, creado en el acto. Ese directorio es el `external_id` de la biblioteca, así que a partir de ahora la biblioteca es `/v1/libraries/local/media` en todas las rutas, y eso no cambia nunca. Con los eventos activados, se publica `file-manager.library_registered`.

## 3. Crear un archivo

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/libraries/local/media/files -d '{
  "name": "lesson-01.mp4", "media_type": "video/mp4", "size_bytes": 734003200,
  "folder": "courses/2026", "metadata": { "unit": "01" }
}'
```

```json
{
  "file": {
    "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e",
    "library": { "provider": "local", "external_id": "media" },
    "folder": "courses/2026",
    "name": "lesson-01.mp4",
    "media_type": "video/mp4",
    "size_bytes": 734003200,
    "status": "pending_upload",
    "expires_at": "2026-12-13T08:58:00.000Z",
    "metadata": { "unit": "01" },
    "sha256": null,
    "local": { "path": "files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e/content" },
    "created_at": "2026-12-11T08:58:00.000Z",
    "updated_at": "2026-12-11T08:58:00.000Z"
  },
  "upload": {
    "protocol": "put",
    "url": "http://localhost:3000/v1/uploads/KzU8htGI_tTSL3YE1imnHNKgU9bHLbSBzjVEonoPPV4",
    "headers": { "content-type": "video/mp4" },
    "expires_at": "2026-12-11T09:58:00.000Z"
  }
}
```

| Campo | Significado |
|---|---|
| `file.uuid` | El identificador del archivo en todas las demás llamadas |
| `file.status` | `pending_upload`: el registro existe, pero el contenido no ha llegado; se espera hasta `expires_at` |
| `upload` | El permiso de subida: envíe el contenido con un solo `PUT` a `url`, con las `headers` indicadas, antes de `expires_at` (`UPLOAD_GRANT_SECONDS`, una hora por defecto) |

Como el módulo local no puede firmar una dirección, `url` apunta al propio servicio. Con S3, Google Cloud Storage o Azure sería una dirección firmada del almacén, y con Bunny Stream una dirección TUS; véase [Subir un archivo](page:guides/upload-a-file). Con los eventos activados, en este momento se publica `file-manager.file_created`.

## 4. Enviar el contenido

```bash
curl -X PUT -H "content-type: video/mp4" --upload-file lesson-01.mp4 \
  "http://localhost:3000/v1/uploads/KzU8htGI_tTSL3YE1imnHNKgU9bHLbSBzjVEonoPPV4"
```

```json
{ "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "status": "available" }
```

Esta llamada no lleva cabecera `Authorization`: el token de la dirección es la credencial, y funciona una sola vez. El servicio reenvía el contenido al disco a medida que llega y nunca lo tiene entero. El archivo está ahora `available`, su tamaño es el que se encuentra en el disco y, con los eventos activados, se publica `file-manager.file_available`.

## 5. Leer el archivo

```bash
curl -H "$AUTH" "$FM/v1/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e?include=renditions"
```

```json
{
  "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e",
  "library": { "provider": "local", "external_id": "media" },
  "folder": "courses/2026",
  "name": "lesson-01.mp4",
  "media_type": "video/mp4",
  "size_bytes": 734003200,
  "status": "available",
  "metadata": { "unit": "01" },
  "sha256": null,
  "local": { "path": "files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e/content" },
  "created_at": "2026-12-11T08:58:00.000Z",
  "updated_at": "2026-12-11T08:58:04.000Z",
  "renditions": [
    { "key": "original", "kind": "original", "media_type": "video/mp4", "has_audio": true, "has_video": true, "size_bytes": 734003200 }
  ]
}
```

El módulo local ofrece una variante, `original`.

## 6. Compartirlo con un permiso de lectura

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST \
  $FM/v1/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e/grants -d '{ "expires_in_seconds": 3600, "max_uses": 3 }'
```

```json
{
  "uuid": "b1411949-95d0-42b9-a668-f39d675b0a9e",
  "file_uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e",
  "rendition": "original",
  "url": "http://localhost:3000/v1/content/l2ObDTyviJdVwMfE7qxNF0KI1PiZWx91X7ZySamEJu8",
  "expires_at": "2026-12-11T10:00:00.000Z",
  "max_uses": 3,
  "uses": 0
}
```

La `url` solo se muestra en esta respuesta; el servicio guarda únicamente la huella de su token. Entréguela a quien necesite leer el archivo. Funciona sin ninguna credencial, tres veces, durante una hora:

```bash
curl -o copy.mp4 "http://localhost:3000/v1/content/l2ObDTyviJdVwMfE7qxNF0KI1PiZWx91X7ZySamEJu8"
```

El módulo local no puede firmar una dirección, así que el propio servicio transmite el contenido, como `application/octet-stream`. Con un proveedor que firma, la misma dirección responde `302` y envía al lector al proveedor; use `curl -L` para seguirla. El cuarto uso responde `410` con el código `grant_gone` y `reason: exhausted`.

## Qué puede fallar

| Respuesta | Causa | Qué hacer |
|---|---|---|
| `401 unauthorized` | La clave es incorrecta, o se rechazó el archivo de claves | Compruebe la clave y que cada entrada del archivo de claves tiene `libraries` |
| `403 insufficient_scope` | A la clave le falta el ámbito de la ruta; `detail` lo nombra | Use una clave con ese ámbito |
| `404 not_found` en la biblioteca | La biblioteca no está registrada, o la clave no puede verla | Compruebe el `provider` y el `external_id` de la biblioteca con `GET /v1/libraries`, y las `libraries` de la clave de servicio |
| `409 library_exists` | La biblioteca ya estaba registrada | Úsela tal como está |
| `422 provider_not_available` | El módulo no está en `PROVIDERS` | Actívelo y reinicie la API y el `worker` |
| `404 not_found` en la subida | El token ya se usó, o el permiso de subida caducó | Vuelva a crear el archivo |
| `422 upload_body_not_raw` | El contenido se envió como JSON | Envíelo en bruto, con su propio tipo de medio |
| `409 file_not_available` en el permiso | El contenido todavía no ha llegado | Envíe primero el contenido |

[Errores](page:reference/errors) enumera todos los códigos y [Resolución de problemas](page:guides/troubleshooting) va de los síntomas a las causas.

## Siguientes pasos

- [Subir un archivo](page:guides/upload-a-file) para todas las formas de enviar contenido, con todos los proveedores.
- [Leer un archivo](page:guides/read-a-file) para los permisos, las variantes y la revocación.
- [Gestionar adjuntos](page:guides/manage-attachments) para añadir subtítulos y miniaturas.
- [Eventos y órdenes](page:guides/events-and-orders) para reaccionar a los archivos a través del bus.
