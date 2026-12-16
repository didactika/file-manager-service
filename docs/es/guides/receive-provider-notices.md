---
title: Recibir avisos de los proveedores
summary: Cómo hacer que Bunny Stream comunique al servicio, mediante un aviso firmado, que un vídeo está listo, qué comprueba el servicio, qué hace con un aviso y qué hacer cuando los avisos no llegan.
order: 80
---

Un *aviso del proveedor* (un webhook) es un mensaje que un proveedor envía al servicio cuando le ocurre algo a un archivo, como un vídeo que ha terminado de codificarse. Sin avisos, el servicio también se entera de que ha llegado el contenido, comprobando el proveedor cada pocos segundos mientras el archivo es nuevo; con ellos, se entera en el acto y no gasta llamadas en comprobar. En esta versión solo envía avisos Bunny Stream, el único módulo con la capacidad `webhooks`.

Un aviso es solo un indicio. El servicio comprueba su firma, pone en cola un trabajo, y el trabajo lee del proveedor el estado real del archivo antes de publicar nada. Un aviso falso o repetido cuesta, como mucho, una llamada al proveedor.

## El camino corto: que lo configure el servicio

Cuando el servicio tiene la clave de la cuenta de Bunny (`BUNNY_ACCOUNT_KEY`), no hace falta nada de lo que sigue. A una biblioteca de vídeo registrada con `POST /v1/providers/bunny-stream/video-libraries` o `POST /v1/providers/bunny-stream/video-libraries/{id}/registration` se le configura en Bunny el webhook con la dirección de este servicio, y el servicio guarda la clave de solo lectura de la biblioteca, que es la clave con la que Bunny firma sus avisos. Para una biblioteca registrada antes, o registrada con `"webhook": false`:

```bash
curl -H "$AUTH" -X PUT $FM/v1/providers/bunny-stream/video-libraries/100001/webhook
```

```json
{
  "webhook_url": "https://files.example.org/v1/providers/bunny-stream/webhooks/100001",
  "library": {
    "provider": "bunny-stream",
    "external_id": "100001",
    "name": "Example library",
    "bunny_stream": { "library_id": "100001", "api_url": "https://video.bunnycdn.com", "tus_url": "https://video.bunnycdn.com/tusupload", "cdn_hostname": "vz-example-100.b-cdn.example.org", "cdn_scheme": "https", "webhook_signature_header": "x-bunnystream-signature" },
    "capabilities": ["direct_upload", "resumable_upload", "signed_urls", "renditions", "attachments", "webhooks", "copy_from_url", "listing"],
    "credentials": {
      "fields": [
        { "name": "api_key", "source": "value", "set_at": "2026-12-11T08:00:00.000Z", "last4": "mple" },
        { "name": "webhook_secret", "source": "value", "set_at": "2026-12-11T08:05:00.000Z", "last4": "nly0" }
      ]
    },
    "created_at": "2026-12-11T08:00:00.000Z",
    "updated_at": "2026-12-11T08:05:00.000Z"
  }
}
```

El resto de esta guía hace lo mismo a mano, para un servicio sin la clave de la cuenta.

## 1. Dar a la biblioteca un secreto de firma

```bash
export FM=https://files.example.org
export AUTH="authorization: Bearer fmk_admin.…"
```

La llamada necesita `libraries:admin`. Elija un secreto aleatorio largo y fíjelo como la credencial `webhook_secret` de la biblioteca:

```bash
openssl rand -hex 32 > etc/compose/secrets/providers/bunny-stream-100001-webhook
curl -H "$AUTH" -H "content-type: application/json" -X PUT $FM/v1/libraries/bunny-stream/100001/credentials -d '{
  "credentials": { "webhook_secret": "secret:bunny-stream-100001-webhook" }
}'
```

Las demás credenciales de la biblioteca se quedan como estaban.

## 2. Indicar a Bunny adónde enviar los avisos

En los ajustes de la biblioteca de vídeos en Bunny, fije la dirección de los avisos en:

```text
https://files.example.org/v1/providers/bunny-stream/webhooks/100001
```

| Parte | Significado |
|---|---|
| `https://files.example.org` | `PUBLIC_BASE_URL`: la API debe ser accesible desde internet en esta dirección |
| `bunny-stream` | El módulo |
| `100001` | El `external_id` de la biblioteca en el servicio: el id de la biblioteca de vídeos en Bunny, `bunny_stream.library_id` |

Use el mismo secreto como secreto de firma de los avisos en Bunny.

## 3. Qué comprueba el servicio

| Comprobación | Cuando falla |
|---|---|
| El módulo de la dirección tiene registrada una biblioteca con ese `external_id` | `404 not_found` |
| El módulo está activado y tiene `webhooks` | `422 provider_not_available` o `501 not_supported` |
| La cabecera que indica el ajuste `webhook_signature_header` (`x-bunnystream-signature` por defecto) contiene el HMAC-SHA256 del cuerpo, exactamente como llegó, con `webhook_secret`, en hexadecimal, con o sin un `sha256=` inicial; comparado en tiempo constante | `401 invalid_signature`, escrito en el registro de auditoría |
| El cuerpo es JSON, su `VideoLibraryId` es el `library_id` de la biblioteca y nombra un vídeo en `VideoGuid` | `401 invalid_signature` |
| Una biblioteca sin `webhook_secret` | Todos los avisos responden `401 invalid_signature` |

Un aviso que pasa las comprobaciones responde `202 Accepted` con `{ "accepted": true }` y pone en cola un trabajo `PROVIDER_NOTIFICATION` para ese vídeo. Si ya hay un trabajo esperando para el mismo vídeo, no se pone en cola un segundo.

## 4. Qué hace el trabajo

El `worker` lee el vídeo de Bunny y aplica su estado, como en cualquier comprobación:

| Qué encuentra | Qué ocurre |
|---|---|
| El vídeo está codificado y el archivo estaba `pending_upload` o `processing` | El archivo pasa a `available`; se publica `file_available` |
| El tamaño o la duración han cambiado en un archivo disponible | Se publica `file_updated` con los nuevos valores |
| Bunny ya no tiene el vídeo de un archivo disponible | Se elimina el archivo; se publica `file_deleted` |
| El vídeo no es un archivo que conozca el servicio | Nada: lo adopta una sincronización |
| El archivo se borró a través del servicio | Nada: se ignora el aviso |

## Comprobar que llegan los avisos

| Dónde | Qué buscar |
|---|---|
| `GET /v1/operations/queue` | Trabajos `PROVIDER_NOTIFICATION` que aparecen a medida que terminan los vídeos |
| `operations.audit_log` | Filas con `subject` `provider:bunny-stream` y `result` `unauthorized`, de avisos rechazados |
| El registro de la API | Peticiones a `/v1/providers/bunny-stream/webhooks/…` |

| Síntoma | Causa | Qué hacer |
|---|---|---|
| Todos los avisos responden `401` | Falta `webhook_secret`, el secreto en Bunny es distinto, el nombre de la cabecera es otro o un proxy cambia el cuerpo | Fije el mismo secreto en ambos lados; fije `webhook_signature_header` con la cabecera que envía Bunny; deje pasar el cuerpo sin cambios |
| Los avisos responden `404` | La dirección no termina en el `external_id` de una biblioteca del módulo, o todavía termina en un nombre que la biblioteca tenía en una versión anterior | Use `/webhooks/<external id>`: en Bunny Stream, el id de la biblioteca de vídeos. `PUT /v1/providers/bunny-stream/video-libraries/{id}/webhook` la vuelve a fijar en Bunny |
| Nunca llega ningún aviso | Bunny no puede llegar a `PUBLIC_BASE_URL` | Abra desde internet la ruta hacia la API. Los archivos siguen pasando a disponibles gracias a las comprobaciones del `worker` |
| Demasiadas peticiones | Los avisos cuentan para `RATE_LIMIT_PER_MINUTE` por dirección | Suba el límite si Bunny envía más de lo que permite |
