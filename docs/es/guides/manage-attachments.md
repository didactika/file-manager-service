---
title: Gestionar adjuntos
summary: Cómo guardar, leer, listar, sustituir y borrar los subtítulos, las miniaturas y los demás adjuntos de un archivo, con condiciones que impiden que alguien sobrescriba lo que no pretendía, uno a uno o varios a la vez.
order: 60
---

Un adjunto es un archivo pequeño guardado junto a un archivo, nombrado por un tipo y una clave, como el subtítulo `caption/es` o la miniatura `thumbnail/default`. Esta guía los guarda, los lee y los borra. [Adjuntos](page:concepts/attachments) explica el modelo. Leer necesita `files:read`; escribir y borrar, `attachments:write`. El módulo de la biblioteca debe guardar adjuntos: todos los módulos lo hacen, y Bunny Stream solo guarda subtítulos.

```bash
export FM=https://files.example.org
export AUTH="authorization: Bearer fmk_attachments.…"
export FILE=0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e
```

## Guardar un subtítulo

```bash
curl -i -H "$AUTH" -H "content-type: application/json" -H "if-none-match: *" -X PUT \
  $FM/v1/files/$FILE/attachments/caption/es -d '{
  "label": "Español", "language": "es", "origin": "manual", "media_type": "text/vtt",
  "content": "WEBVTT\n\n00:00:01.200 --> 00:00:04.380\nBienvenidos a la primera sesión del curso.\n"
}'
```

| Parte | Significado |
|---|---|
| `caption/es` en la ruta | El tipo y la clave. El tipo tiene como máximo 40 caracteres y la clave 120, de letras, dígitos, `_`, `.`, `:` y `-` |
| `if-none-match: *` | Guardarlo solo si todavía no existe. Opcional |
| `label` | Un nombre para las personas. Opcional |
| `language` | Una etiqueta BCP 47, o `mul` para varios idiomas. Opcional |
| `origin` | `manual` (una persona) o `generated` (un proceso automático); `manual` cuando se omite |
| `media_type` | El tipo de medio del contenido. Obligatorio |
| `content` | El contenido, como texto. Obligatorio |
| `encoding` | `utf-8` (valor predeterminado) o `base64` para un contenido binario |

```text
HTTP/1.1 201 Created
etag: "3f92e7c96a4e84bde28073ba683eeb359d577a8d07e0cc2f1326952424791776"
content-type: application/json
```

```json
{
  "kind": "caption",
  "key": "es",
  "label": "Español",
  "language": "es",
  "origin": "manual",
  "sha256": "3f92e7c96a4e84bde28073ba683eeb359d577a8d07e0cc2f1326952424791776",
  "media_type": "text/vtt",
  "size_bytes": 82,
  "updated_at": "2026-12-11T09:02:18.300Z"
}
```

La respuesta es `201` la primera vez y `200` cuando sustituye uno existente. El `etag` es la huella del contenido, entre comillas; guárdelo para sustituir el adjunto con seguridad más adelante. Se publica `attachment_stored` cuando cambia el contenido, el origen o el idioma.

## Guardar una miniatura

El contenido binario va en base64:

```bash
curl -H "$AUTH" -H "content-type: application/json" -X PUT $FM/v1/files/$FILE/attachments/thumbnail/default -d "{
  \"origin\": \"generated\", \"media_type\": \"image/jpeg\", \"encoding\": \"base64\",
  \"content\": \"$(base64 -w0 thumbnail.jpg)\"
}"
```

Una vez decodificado, un adjunto ocupa como máximo 5 MiB; uno mayor responde `422 attachment_too_large`. El cuerpo JSON en su conjunto también está limitado por `BODY_LIMIT_BYTES`.

## Leer un adjunto

La misma dirección da la ficha o el contenido, según `Accept`:

| `Accept` | Respuesta |
|---|---|
| Ausente, o uno que incluye `application/json` | La ficha, como JSON |
| Cualquier otro, como `text/vtt` o `*/*` | El contenido, con su propio tipo de medio, leído del proveedor |

```bash
curl -H "$AUTH" -H "accept: application/json" $FM/v1/files/$FILE/attachments/caption/es
curl -H "$AUTH" -H "accept: text/vtt" $FM/v1/files/$FILE/attachments/caption/es
```

Ambas llevan el `etag`. curl envía `Accept: */*` cuando no se le indica otra cosa, así que recibe el contenido.

Liste los adjuntos de un archivo, ordenados por tipo y clave, todos o solo los de un tipo:

```bash
curl -H "$AUTH" $FM/v1/files/$FILE/attachments
curl -H "$AUTH" "$FM/v1/files/$FILE/attachments?kind=caption"
```

La respuesta es una página HAL de los adjuntos que coinciden, ordenados por tipo y por clave: `data`, `pagination` y `_links`, pedida con `page` y `limit` (50 por defecto, hasta 200). Cualquier otro parámetro responde `400 invalid_request`. `GET /v1/files/{uuid}?include=attachments` da la misma lista dentro del archivo.

## Sustituir sin sobrescribir a nadie

Para sustituir un adjunto solo si nadie lo ha cambiado desde que usted lo leyó, envíe su ETag en `If-Match`:

```bash
curl -H "$AUTH" -H "content-type: application/json" \
  -H 'if-match: "3f92e7c96a4e84bde28073ba683eeb359d577a8d07e0cc2f1326952424791776"' -X PUT \
  $FM/v1/files/$FILE/attachments/caption/es -d '{ "language": "es", "origin": "manual", "media_type": "text/vtt", "content": "WEBVTT\n\n…" }'
```

| Condición | Se cumple cuando | En caso contrario |
|---|---|---|
| `If-None-Match: *` | El adjunto no existe | `412 precondition_failed`, no se escribe nada |
| `If-Match: "<etag>"` | Existe y su huella es esta | `412 precondition_failed`, no se escribe nada |
| Ninguna | Siempre | |

Un proceso automático que nunca debe sustituir el trabajo de una persona lee primero la ficha y después:

| Qué encuentra | Qué envía |
|---|---|
| Nada | `If-None-Match: *` |
| `origin: generated` | `If-Match` con su ETag |
| `origin: manual` | Nada: lo deja |

Un servicio del bus obtiene lo mismo con la orden `store_attachment` y `replace: generated_only`; véase [Eventos y órdenes](page:guides/events-and-orders).

## Guardar varios a la vez

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/files/$FILE/attachments/batch -d '{
  "items": [
    { "kind": "caption", "key": "en-auto", "label": "English (auto)", "language": "en", "origin": "generated",
      "media_type": "text/vtt", "content": "WEBVTT\n\n…", "if_none_match": "*" },
    { "kind": "caption", "key": "es-auto", "label": "Español (auto)", "language": "es", "origin": "generated",
      "media_type": "text/vtt", "content": "WEBVTT\n\n…", "if_match": "d84773edb94ff901a04f96429e72e2d398806fa01eaa33333a03c6ae69c0fd9e" }
  ]
}'
```

```json
{
  "results": [
    { "kind": "caption", "key": "en-auto", "status": "stored", "sha256": "bb1b0e556a1439bc02a39c1d971b84da35f04f52f5202c1b6e2aa6af0325aba0" },
    { "kind": "caption", "key": "es-auto", "status": "precondition_failed" }
  ]
}
```

Hasta 64 elementos de un mismo archivo, cada uno con su propia condición en `if_none_match` o `if_match` (la huella, entre comillas o no). Un elemento cuya condición falla se informa como `precondition_failed` y los demás se guardan, todos en una sola transacción para sus fichas y sus eventos. El mismo tipo y la misma clave dos veces en un lote responden `400`. Un elemento demasiado grande o de un tipo que el proveedor no guarda hace fallar toda la llamada.

## Borrar un adjunto

```bash
curl -H "$AUTH" -X DELETE $FM/v1/files/$FILE/attachments/caption/en-auto
```

La respuesta es `204`: el contenido se borra en el proveedor, la ficha en el servicio, y se publica `attachment_removed`.

Para borrarlo solo si nadie lo ha cambiado desde que usted lo leyó, envíe su ETag:

```bash
curl -H "$AUTH" -H 'if-match: "bb1b0e556a1439bc02a39c1d971b84da35f04f52f5202c1b6e2aa6af0325aba0"' -X DELETE \
  $FM/v1/files/$FILE/attachments/caption/en-auto
```

Si la huella es distinta, la respuesta es `412 precondition_failed` y no se borra nada.

## Bunny Stream

Una biblioteca de Bunny Stream solo guarda adjuntos del tipo `caption`, como subtítulos del vídeo en el reproductor de Bunny:

- la clave pasa a ser el código de idioma del subtítulo en Bunny, así que use el idioma, como `es` o `es-auto`;
- la etiqueta pasa a ser su nombre en Bunny, o la clave cuando no hay etiqueta;
- leer el contenido necesita el ajuste `cdn_hostname` de la biblioteca, y lee el archivo `.vtt` desde la red de distribución.

Cualquier otro tipo responde `422 attachment_kind_not_supported`.

## Qué puede fallar

| Respuesta | Causa | Qué hacer |
|---|---|---|
| `400 invalid_request` | Un tipo o una clave con caracteres no permitidos, un campo que no está en el contrato, un par repetido en un lote | `detail` nombra el problema |
| `404 not_found` | El archivo o el adjunto no existe, o la credencial no puede ver la biblioteca | Compruebe el `uuid`, el tipo y la clave |
| `412 precondition_failed` | La condición no se cumplió: el adjunto existe, o ha cambiado | Vuelva a leerlo y decida |
| `422 attachment_too_large` | Más de 5 MiB una vez decodificado | Redúzcalo |
| `422 attachment_kind_not_supported` | Bunny Stream y un tipo distinto de `caption` | Guárdelo en otra biblioteca, o como subtítulo |
| `422 library_setting_missing` | Se lee un subtítulo de una biblioteca de Bunny Stream sin `cdn_hostname` | Fije `cdn_hostname` |
| `501 not_supported` | El módulo no guarda adjuntos | No es el caso de ningún módulo de esta versión |
| `502 provider_error` | El proveedor no guardó o no devolvió el contenido | Vuelva a intentarlo |
