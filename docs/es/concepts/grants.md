---
title: Permisos
summary: Los dos tipos de permiso, de subida y de lectura, lo que cada uno permite hacer a quien lo tiene, cuánto tiempo vive, cómo se redirige una lectura al proveedor o se transmite, y cómo se revocan y se conservan los permisos.
order: 40
---

Un *permiso* es una autorización que funciona sin una credencial de la API: quien lo tiene puede hacer una sola cosa, durante un tiempo limitado. El servicio entrega dos tipos. Un *permiso de subida* permite a un cliente enviar el contenido de un archivo nuevo. Un *permiso de lectura* permite a cualquiera que lo tenga leer una variante de un archivo.

## Permisos de subida

Un permiso de subida llega en la respuesta de `POST /v1/libraries/{provider}/{external_id}/files`:

```json
{
  "protocol": "put",
  "url": "https://media-example.s3.example.org/videos/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e/content?X-Amz-…",
  "headers": { "content-type": "video/mp4" },
  "expires_at": "2026-12-11T09:58:00.000Z"
}
```

| Campo | Significado |
|---|---|
| `protocol` | `put`: un solo `PUT` con todo el contenido a `url`. `tus`: una subida TUS, reanudable tras un corte. El contrato también menciona `multipart`, que ningún módulo de esta versión entrega |
| `url` | Adónde enviar el contenido: una dirección firmada del proveedor, o `PUT /v1/uploads/{token}` del servicio |
| `headers` | Las cabeceras que hay que enviar con la subida, tal como las calculó el módulo |
| `expires_at` | Cuándo deja de funcionar: `UPLOAD_GRANT_SECONDS` después de la creación (una hora por defecto) |

Lo que puede hacer quien tiene un permiso de subida depende de su tipo:

| Tipo | Módulos | Permite a quien lo tiene |
|---|---|---|
| `PUT` firmado del almacén | `s3`, `gcs`, `azure-blob` | Escribir la única clave del archivo, con el tipo de medio indicado, hasta que caduca. La dirección se firma con las credenciales de la biblioteca; las credenciales nunca llegan al cliente |
| Firma TUS | `bunny-stream` | Subir el único vídeo reservado para el archivo, hasta que caduca. La firma es un SHA-256 de la biblioteca, su clave de API, la caducidad y el vídeo; la clave de API en sí nunca llega al cliente |
| Dirección del servicio | `local`, `webdav`, `bunny-storage` | Enviar el contenido del archivo una sola vez. El token son 256 bits aleatorios; el servicio solo guarda su SHA-256 |

Un permiso de subida es la única dirección firmada por un proveedor que devuelve la API. El servicio no lo guarda una vez creado el archivo, salvo como la huella del token de una subida a través del servicio, que se borra cuando termina la subida, o por la retención después de que haya caducado.

## Permisos de lectura

Un permiso de lectura es una dirección del servicio:

```text
https://files.example.org/v1/content/l2ObDTyviJdVwMfE7qxNF0KI1PiZWx91X7ZySamEJu8
```

Permite a quien lo tiene leer una variante de un archivo, sin ninguna otra credencial, mientras es válido. Se crea de dos formas:

| Forma | Quién | Respuesta |
|---|---|---|
| `POST /v1/files/{uuid}/grants` | Un cliente con `grants:create` sobre la biblioteca del archivo | `201` con el permiso y su `url` |
| La orden `issue_read_grant` | Otro servicio, a través del bus | El evento `read_grant_issued`, con la `url` sellada para ese servicio cuando se conoce su clave |

Un permiso solo se crea para un archivo `available` y para una variante que el archivo tiene: `original` por defecto, o la clave de otra variante, como `play_720p` de Bunny Stream. `rendition` también puede ser `audio`, a través de la API o de la orden: el servicio elige la variante más ligera con audio, primero las variantes que solo tienen audio, después las derivadas del original (primero el menor tamaño conocido y luego la menor altura de imagen que indique el proveedor) y el original en último lugar. Solo mira lo que cualquier proveedor puede indicar, nunca los nombres de las variantes, así que quien pide `audio` no necesita conocer el proveedor.

### Su vida

| Propiedad | Se fija con | Valor predeterminado | Límite |
|---|---|---|---|
| Caducidad | `expires_in_seconds` | `READ_GRANT_MAX_SECONDS` (un día) | Al menos 60 segundos; lo que supere `READ_GRANT_MAX_SECONDS` se recorta a ese valor |
| Usos | `max_uses` | Sin límite (`null`) | De 1 a 1,000,000 |
| Revocación | `DELETE /v1/grants/{uuid}` con `grants:create` | | Surte efecto en el acto |

El token son 256 bits aleatorios. El servicio solo guarda su SHA-256, así que la `url` se muestra una sola vez, en la respuesta que lo crea, y no se puede volver a leer. Un permiso no aparece en ningún listado; guarde su `uuid` para revocarlo.

### Qué hace un uso

Un uso es un `GET` de la dirección. El servicio:

1. cuenta el uso en una sola sentencia de base de datos que suma uno a `uses` solo si el permiso no está revocado, no ha caducado y le quedan usos, de modo que dos lectores que compiten por el último uso no pueden ganar ambos;
2. escribe el uso en el registro de auditoría;
3. cuando el módulo de la biblioteca tiene `signed_urls` y puede firmar la variante, responde `302 Found` con `Location` apuntando a una dirección que el proveedor ha firmado para `READ_URL_SECONDS` (cinco minutos por defecto);
4. si no, lee el contenido del proveedor y lo transmite en la respuesta, con su tipo de medio y, cuando se conoce, su longitud.

```text
reader ──GET /v1/content/{token}──► api ──UPDATE uses+1 WHERE valid──► PostgreSQL
                                     │
              signs ─────────────────┤──────────── cannot sign
                │                                      │
        302 Location: signed address           200, content streamed
                │                                      │
reader ──GET──► provider (ranges allowed)        provider ──► api ──► reader
```

Un lector que sigue la redirección lee del proveedor y le pide rangos, de modo que un reproductor de vídeo puede saltar a cualquier momento. La dirección firmada solo vive unos minutos: un reproductor que necesite el contenido durante más tiempo vuelve a pedir el permiso, lo que gasta otro uso. Fije `max_uses` teniéndolo en cuenta, o déjelo sin límite.

| Módulo | Una lectura es |
|---|---|
| `s3`, `gcs`, `azure-blob` | Una redirección a un `GET` firmado del almacén |
| `bunny-stream` | Una redirección a la red de distribución de `cdn_hostname`: firmada con `token_key` cuando la biblioteca la tiene, sin firmar en los demás casos |
| `bunny-storage` | Una redirección a una dirección firmada de la pull zone cuando están fijados `pull_zone_url` y `token_key`; en los demás casos, se transmite a través del servicio |
| `local`, `webdav` | Se transmite a través del servicio |

### Cuándo deja de funcionar

| Respuesta | `code` | Cuándo |
|---|---|---|
| `404` | `not_found` | Ningún permiso tiene este token, o el token no está bien formado |
| `410` | `grant_revoked` | Se revocó |
| `410` | `grant_expired` | Ha pasado `expires_at` |
| `410` | `grant_exhausted` | Se usó `max_uses` veces |

Borrar el archivo borra sus permisos, y sus direcciones responden `404`.

## Lo que no hace un permiso

- Un permiso de lectura lee; no puede cambiar, borrar ni listar nada, y llega a una sola variante de un solo archivo.
- No revela las credenciales del proveedor. La dirección a la que redirige está firmada para unos minutos, y ningún evento lleva una.
- Un permiso de subida no se puede usar para escribir ninguna otra clave, vídeo o archivo.

## Cuánto tiempo se conservan los permisos

Los permisos de lectura se quedan en `file_manager.access_grant` durante `RETENTION_GRANT_DAYS` (siete días por defecto) después de su revocación o su caducidad, y después la retención los borra. Las subidas pendientes las borra la primera ejecución de la retención tras su caducidad. Cada uso, rechazado o no, se queda en el registro de auditoría durante `RETENTION_AUDIT_DAYS`.
