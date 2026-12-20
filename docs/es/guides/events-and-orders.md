---
title: Eventos y órdenes
summary: Cómo escuchar los eventos del servicio y cómo pedirle permisos de lectura y adjuntos a través del bus de mensajes, con las claves de enrutamiento, un ejemplo completo de cada mensaje, las reglas sobre el orden y la repetición, las alertas para los operadores y cómo firmar y comprobar los mensajes.
order: 90
---

Además de su API HTTP, el servicio se comunica a través de un bus de mensajes RabbitMQ. Publica *eventos*, mensajes que cuentan lo que les ha ocurrido a sus bibliotecas, archivos y adjuntos, y toma tres *órdenes*, mensajes que le piden que haga algo: `issue_read_grant`, `store_attachment` y `read_attachment`. Con ellos, otro servicio puede reaccionar a los archivos nuevos, leerlos y guardar adjuntos sin llamar nunca a la API.

[Referencia: eventos](page:reference/events) enumera todos los campos de todos los mensajes; el [documento AsyncAPI](asset:api/asyncapi.yaml) es el contrato.

## Qué necesita

| Qué | Dónde |
|---|---|
| Un broker de mensajes RabbitMQ | `RABBITMQ_URL` del `publisher` y del `subscriber`. Use `amqps` |
| Los eventos activados | `EVENTS_ENABLED=true` en la `api`, el `worker` y el `subscriber`, que escriben en la bandeja de salida |
| El `publisher` en marcha | Envía los eventos |
| El `subscriber` en marcha | Toma las órdenes. No hace falta si solo escucha eventos |
| El exchange | `EVENT_EXCHANGE`, un exchange de tipo topic, `events` por defecto |
| El espacio de nombres | `EVENT_NAMESPACE`, `file-manager` por defecto: la primera parte de todas las claves de enrutamiento de este servicio |

Con Docker Compose, el perfil `events` arranca el broker de mensajes, el `publisher` y el `subscriber`; véase [Instalación](page:getting-started/installation).

## Claves de enrutamiento

Cada mensaje viaja por el exchange con la clave de enrutamiento `<namespace>.<name>`, y su propiedad AMQP `type` contiene el mismo valor. Con los valores predeterminados:

| Clave de enrutamiento | Tipo | Lo envía | Cuándo |
|---|---|---|---|
| `file-manager.library_registered` | Evento | El servicio | Se registró una biblioteca |
| `file-manager.library_updated` | Evento | El servicio | Se renombró una biblioteca |
| `file-manager.library_removed` | Evento | El servicio | Se eliminó una biblioteca del servicio |
| `file-manager.file_created` | Evento | El servicio | Un archivo existe; su contenido no ha llegado |
| `file-manager.file_available` | Evento | El servicio | Su contenido está en el proveedor y se puede leer |
| `file-manager.file_updated` | Evento | El servicio | Cambió algo de la ficha de un archivo |
| `file-manager.file_deleted` | Evento | El servicio | Se borró un archivo |
| `file-manager.attachment_stored` | Evento | El servicio | Se guardó o se sustituyó un adjunto, o se completó un `store_attachment` |
| `file-manager.attachment_removed` | Evento | El servicio | Se eliminó un adjunto |
| `file-manager.library_synchronised` | Evento | El servicio | Terminó una sincronización |
| `file-manager.notification_generated` | Evento | El servicio | Un trabajo en segundo plano terminó con un fallo; pensado para los operadores |
| `file-manager.issue_read_grant` | Orden | Usted | Quiere leer un archivo |
| `file-manager.read_grant_issued` | Evento | El servicio | La respuesta: el permiso |
| `file-manager.read_grant_refused` | Evento | El servicio | La respuesta: no hay permiso, y por qué |
| `file-manager.store_attachment` | Orden | Usted | Quiere guardar un adjunto |
| `file-manager.read_attachment` | Orden | Usted | Quiere el contenido de un adjunto, como un subtítulo escrito por una persona |
| `file-manager.attachment_refused` | Evento | El servicio | La respuesta: no se guardó, y por qué |

Todos los mensajes son JSON. Empiezan por `uuid`, el identificador del mensaje, y `fired_at`, cuándo ocurrió, en ISO 8601 UTC con milisegundos, según el reloj del proceso que lo escribió. Después vienen los objetos del dominio en snake_case. Ningún mensaje lleva el contenido de un archivo, una credencial ni una dirección de un proveedor.

## Escuchar los eventos

Declare una cola propia y vincúlela al exchange con las claves de enrutamiento exactas que necesite, por ejemplo:

```text
file-manager.file_available
file-manager.file_deleted
```

Un archivo subido y movido más tarde publica, por orden temporal, `file_created`, `file_available` y `file_updated`:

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
    { "key": "play_720p", "kind": "video", "has_audio": true, "has_video": true, "size_bytes": null }
  ],
  "attachments": [{ "kind": "thumbnail", "key": "default", "language": null, "origin": "generated" }]
}
```

`file_available` lleva lo que un consumidor necesita para actuar sin volver a preguntar: la ficha del archivo, con `media` cuando el proveedor ya ha dicho la duración, hasta 16 variantes leídas del proveedor cuando se publicó, y las fichas de sus adjuntos. Para leer el contenido, pida un permiso de lectura, a través de la API o con `issue_read_grant`.

```json
{
  "uuid": "d7a0da7f-499a-49b4-8809-f43ed865cccd",
  "fired_at": "2026-12-11T12:10:00.000Z",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "library": { "provider": "bunny-stream", "external_id": "100001" } },
  "changes": { "folder": "courses/2027", "metadata": { "unit": "01", "year": "2027" } }
}
```

`file_updated` solo lleva los campos que han cambiado, cada uno con su nuevo valor completo. `file_deleted` solo lleva `file.uuid` y `file.library`. [Referencia: eventos](page:reference/events) tiene un ejemplo de cada uno de los demás eventos.

## Pedir un permiso de lectura

Publique en el exchange `events`, con la clave de enrutamiento `file-manager.issue_read_grant`, la propiedad AMQP `type` con ese mismo valor y la propiedad `message_id` con el `uuid` del mensaje:

```json
{
  "uuid": "e6c1d083-2766-41b4-9299-5c288077c9b2",
  "fired_at": "2026-12-11T09:05:00.000Z",
  "request": { "uuid": "a4e7a105-71e8-43a5-a683-46692e4926fd", "reference": "unit-01" },
  "requester": "example-requester",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e" },
  "rendition": "audio",
  "expires_in_seconds": 21600,
  "max_uses": 20
}
```

| Campo | Obligatorio | Significado |
|---|---|---|
| `request.uuid` | Sí | Lo elige usted; la respuesta lo lleva, para que la reconozca |
| `request.reference` | No | Un texto propio, como máximo 200 caracteres, que se devuelve sin cambios. Sin secretos ni datos personales |
| `requester` | Sí | Su `EVENT_NAMESPACE`. La dirección de la respuesta se sella para este espacio de nombres cuando el servicio tiene su clave |
| `file.uuid` | Sí | El archivo |
| `rendition` | Sí | `original`, la clave de una variante, o `audio`: la variante más ligera con audio que se pueda leer en ese momento, primero las que solo tienen audio, después las derivadas del original por tamaño o resolución y el original en último lugar |
| `expires_in_seconds` | No | Al menos 60; como máximo, y por defecto, `READ_GRANT_MAX_SECONDS` |
| `max_uses` | No | De 1 a 1,000,000; sin límite cuando se omite |

La respuesta es un evento. Cuando se emite el permiso:

```json
{
  "uuid": "fe714d5f-5ff2-4b76-bd69-3567c0dcee86",
  "fired_at": "2026-12-11T09:05:01.200Z",
  "request": { "uuid": "a4e7a105-71e8-43a5-a683-46692e4926fd", "reference": "unit-01" },
  "requester": "example-requester",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e" },
  "grant": {
    "uuid": "16f551b8-fd40-4468-b1b8-5e6febafb31f",
    "rendition": "play_240p",
    "url": "sealed:v1:d40f36cc57aa349ac68b93d36c3b87e1:8RiP19EaxVQRmsbEy-TAMH7-JV9q8-elyfe_QGdSxvZElgik14cWE8z…",
    "expires_at": "2026-12-11T15:05:01.200Z",
    "max_uses": 20
  }
}
```

`grant.rendition` es la variante elegida. `grant.url` es la dirección del permiso, sellada para el solicitante cuando el `EVENT_RECIPIENT_KEYS_FILE` del servicio tiene su clave, o en claro, como `https://files.example.org/v1/content/…`, cuando no la tiene. Todo servicio vinculado a esta clave de enrutamiento ve el evento; por eso conviene sellar la dirección. Ábrala con su `EVENT_ENCRYPTION_KEY_FILE`; véase [Seguridad](page:concepts/security).

Cuando no se puede emitir ningún permiso:

```json
{
  "uuid": "64bf4a00-6599-40cf-88e0-245680ec9fe8",
  "fired_at": "2026-12-11T09:05:01.000Z",
  "request": { "uuid": "a4e7a105-71e8-43a5-a683-46692e4926fd", "reference": "unit-01" },
  "requester": "example-requester",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e" },
  "failure": { "reason_code": "no_audio", "message": "No rendition of the file has audio.", "retryable": false }
}
```

| `reason_code` | Reintentable | Significado |
|---|---|---|
| `file_not_found` | No | No existe ese archivo |
| `file_not_available` | No | El archivo falló o caducó. Una orden para un archivo cuyo contenido no ha llegado, o que su proveedor prepara, no se rechaza: espera, cada `ORDER_PENDING_RETRY_MS`, y se responde cuando se emite el permiso |
| `invalid_order` | No | La orden no sigue su esquema |
| `no_audio` | No | Ninguna variante del archivo tiene audio |
| `rendition_not_found` | No | El archivo no tiene ninguna variante con esa clave |
| `retries_exhausted` | Sí | La orden falló en todos sus intentos, por ejemplo porque el proveedor no respondió |

## Devolver permisos de lectura

Cuando termina un trabajo que leyó un archivo, sea cual sea su final, revoque los permisos que se le emitieron, para que una dirección que se haya filtrado deje de funcionar antes de caducar. Publique `file-manager.revoke_read_grant` como arriba, nombrando un permiso en `grant` o hasta 100 en `grants`:

```json
{
  "uuid": "1f6b2c8d-4e3a-4b5c-9d7e-0a1b2c3d4e5f",
  "fired_at": "2026-12-11T11:30:00.000Z",
  "request": { "uuid": "7c2e9a4b-1d3f-4e5a-8b6c-9d0e1f2a3b4c", "reference": "unit-01" },
  "requester": "example-requester",
  "grant": { "uuid": "16f551b8-fd40-4468-b1b8-5e6febafb31f" }
}
```

El servicio revoca solo los permisos que emitió un `issue_read_grant` del mismo `requester`, firmado con la misma clave (o sin firmar cuando aquel lo estaba), de archivos de las bibliotecas que `ORDER_REQUESTER_LIBRARIES` da al solicitante. Un permiso ya revocado conserva el instante de su primera revocación, así que enviar de nuevo la orden, u otra que nombre los mismos permisos, no hace daño. La respuesta lista lo revocado, y en `not_found` lo que no:

```json
{
  "uuid": "3b8d4e0f-6a5c-4d7e-9f0a-2c3d4e5f6071",
  "fired_at": "2026-12-11T11:30:00.400Z",
  "request": { "uuid": "7c2e9a4b-1d3f-4e5a-8b6c-9d0e1f2a3b4c", "reference": "unit-01" },
  "requester": "example-requester",
  "grants": [{ "uuid": "16f551b8-fd40-4468-b1b8-5e6febafb31f", "revoked_at": "2026-12-11T11:30:00.350Z" }],
  "not_found": []
}
```

Cuando no se pudo revocar ninguno de los permisos nombrados, la respuesta es `read_grant_revocation_refused` con `grant_not_found`; una orden que nombra `grant` y `grants` a la vez, o ninguno, se rechaza con `invalid_order`. Los permisos emitidos antes de que existiera esta orden no llevan solicitante y solo se revocan por la API, o se dejan caducar.

## Pedir que se guarde un adjunto

Publique `file-manager.store_attachment`:

```json
{
  "uuid": "07e315f2-fbd6-4360-b627-c2db5f28989b",
  "fired_at": "2026-12-11T09:40:00.000Z",
  "request": { "uuid": "a4e7a105-71e8-43a5-a683-46692e4926fd", "reference": "unit-01" },
  "requester": "example-requester",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e" },
  "attachment": {
    "kind": "caption",
    "key": "es-auto",
    "label": "Español (auto)",
    "language": "es",
    "origin": "generated",
    "media_type": "text/vtt",
    "content": "WEBVTT\n\n00:00.000 --> 00:02.500\nBienvenidos al curso.\n",
    "encoding": "utf-8"
  },
  "replace": "generated_only"
}
```

`attachment` es el cuerpo de `PUT /v1/files/{uuid}/attachments/{kind}/{key}` con su `kind` y su `key`, y nada más. `replace` indica qué hacer cuando el adjunto ya existe:

| `replace` | Escribe cuando | Rechaza con |
|---|---|---|
| `always` | Siempre | |
| `generated_only` | No hay ninguno, o el que hay tiene `origin: generated` | `manual_exists` |
| `never` | No hay ninguno | `exists` |

Diga lo que diga `replace`, gana la orden más reciente por `fired_at`, lleguen en el orden que lleguen: un adjunto guarda cuándo se pidió la escritura que contiene (el `fired_at` de su orden, o el momento en que lo escribió la API), y una orden pedida antes se rechaza con `superseded`.

El contenido ocupa como máximo 5 MiB una vez decodificado, y la orden entera como máximo el `EVENT_MAX_BYTES` del emisor. Cuando se guarda, la respuesta es `attachment_stored`, publicada incluso cuando el contenido no ha cambiado, con la solicitud y el solicitante:

```json
{
  "uuid": "7c2e4a6b-8d0f-4b2c-9e4a-6c8e0a2c4e6a",
  "fired_at": "2026-12-11T09:40:01.400Z",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "library": { "provider": "bunny-stream", "external_id": "100001" } },
  "attachment": { "kind": "caption", "key": "es-auto", "language": "es", "origin": "generated", "sha256": "9b1c3e5a7d9f1b3d5f7a9c1e3a5c7e9b1d3f5a7c9e1b3d5f7a9c1e3a5c7e9b1d" },
  "request": { "uuid": "a4e7a105-71e8-43a5-a683-46692e4926fd", "reference": "unit-01" },
  "requester": "example-requester"
}
```

Cuando no se guarda:

```json
{
  "uuid": "5d7e9f1a-3b5c-4d7e-8f9a-1b3c5d7e9f1a",
  "fired_at": "2026-12-11T09:40:01.000Z",
  "request": { "uuid": "a4e7a105-71e8-43a5-a683-46692e4926fd", "reference": "unit-01" },
  "requester": "example-requester",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e" },
  "attachment": { "kind": "caption", "key": "es-auto" },
  "failure": { "reason_code": "manual_exists", "message": "A person wrote the attachment; it is not replaced.", "retryable": false }
}
```

| `reason_code` | Reintentable | Significado |
|---|---|---|
| `manual_exists` | No | `replace` era `generated_only` y una persona escribió el adjunto |
| `exists` | No | `replace` era `never` y ya hay uno |
| `file_not_found` | No | No existe ese archivo |
| `superseded` | No | El adjunto guarda una escritura pedida después de esta orden, por `fired_at` |
| `invalid_attachment` | No | El adjunto no sigue su esquema (también un base64 que no es base64, o un texto con un carácter NUL o UTF-16 roto), ocupa más de 5 MiB o la biblioteca no puede guardarlo, como un tipo distinto de `caption` en Bunny Stream; `message` indica cuál |
| `retries_exhausted` | Sí | La orden falló en todos sus intentos |

## Qué le ocurre a una orden

| Situación | Qué ocurre |
|---|---|
| La orden es válida | El `subscriber` la guarda a través de la bandeja de entrada y pone en cola un trabajo para ella; el `worker` lo ejecuta y publica la respuesta en la misma transacción que el trabajo |
| El mismo mensaje se entrega dos veces | La bandeja de entrada reconoce su `message_id`, y el trabajo y la respuesta se nombran según el `uuid` de la orden: se ejecuta y se responde una sola vez |
| El mensaje no sigue su esquema | Se confirma, nunca se reintenta, y se responde en el acto con su rechazo e `invalid_order` cuando nombra `uuid`, `request.uuid`, `requester` y `file.uuid` (solo los tres primeros en `revoke_read_grant`); si no, solo se registra como `Ignored the order <type> <id>: <problem>` |
| Un `store_attachment` cuyo único fallo está en su `attachment` | Se responde en el acto con `attachment_refused` e `invalid_attachment`, para que usted sepa por qué |
| Lleva campos que esta versión no conoce, en cualquier nivel salvo dentro de `attachment` | Se descartan y la orden se acepta, para que un emisor pueda añadir un campo antes de que el servicio lo lea |
| Un texto tiene un carácter NUL o UTF-16 roto, que la base de datos no puede guardar | La bandeja de entrada la guarda con esos caracteres sustituidos, así que nunca se recoge una y otra vez, y se responde una sola vez con `invalid_order` (`invalid_attachment` dentro de `attachment`); la respuesta devuelve como mucho 200 caracteres de `reference`, con esos caracteres sustituidos por U+FFFD |
| Su firma o un campo sellado no pasan las comprobaciones | Se confirma y se registra como rechazado; nunca se reintenta y nada lo responde |
| No se puede guardar, por ejemplo porque la base de datos no responde | Va a `ORDER_RETRY_QUEUE` (`<ORDER_QUEUE>.retry` por defecto) y vuelve tras `ORDER_RETRY_DELAY_MS` (10 segundos). Tras `ORDER_MAX_ATTEMPTS` (5), va a `ORDER_DEAD_LETTER_QUEUE` (`<ORDER_QUEUE>.dead` por defecto) |
| Su trabajo falla, por ejemplo porque el proveedor está caído | Se vuelve a intentar con esperas crecientes; cuando se agotan sus intentos, la respuesta es un rechazo con `retries_exhausted` |

El `subscriber` lee de `ORDER_QUEUE` (`file-manager.orders` por defecto), vinculada al exchange con una clave de enrutamiento exacta por orden, y toma hasta `ORDER_PREFETCH` mensajes a la vez (16). Los mensajes de cualquier otro tipo en esa cola se ignoran. Los trabajos de las órdenes van antes que el resto del trabajo en segundo plano del `worker`.

Una orden actúa en nombre de `order:<requester>`, o de la clave que la firmó cuando se comprueban las firmas, solo con los ámbitos que necesita (`files:read`, más `grants:create` en `issue_read_grant` y `revoke_read_grant`, o `attachments:write` en `store_attachment`), sobre las bibliotecas que `ORDER_REQUESTER_LIBRARIES` da a su solicitante; sin esa variable, sobre todas las bibliotecas. Se escribe en el registro de auditoría como una llamada a la API. Un `subscriber` desplegado no arranca con `EVENT_SIGNATURE_CHECK=off` salvo con `EVENT_SIGNATURE_CHECK_OFF_ACCEPTED=true`.

La respuesta se conserva en el outbox, marcada como respuesta, hasta que una cola del solicitante la recoge: nunca se da por publicada como un hecho que nadie escucha. Las respuestas a `revoke_read_grant` son la excepción: los permisos ya están revocados y nadie las espera, así que una que ninguna cola recoge cuenta como publicada y no genera ningún aviso. Tras `OUTBOX_ANSWER_ALERT_ATTEMPTS` devoluciones del broker, `notification_generated` (`order_answer_undeliverable`) lo indica.

## Orden y repetición

- **No hay un orden pactado entre mensajes.** Los eventos pueden llegar en un orden distinto de aquel en que ocurrieron; un `file_updated` puede llegar antes que el `file_available` del mismo archivo. Guarde el estado de cada archivo por `file.uuid` y compare `fired_at`: aplique solo lo que sea más reciente.
- **Repetición.** Un evento puede entregarse más de una vez. Su `uuid` lo identifica: omita uno que ya haya tratado.
- **Una respuesta por orden.** Cada mensaje de orden recibe exactamente una respuesta, cuyo `uuid` se deriva del `uuid` de la orden. Dos mensajes de orden con `uuid`s distintos son dos órdenes, aunque tengan el mismo `request.uuid`.
- **Un evento existe si y solo si su cambio se guardó.** Los eventos se escriben en la bandeja de salida en la misma transacción que el cambio, y el `publisher` los envía después. Si el broker de mensajes está caído, esperan en la bandeja de salida.

El `publisher` lee la bandeja de salida cada `PUBLISH_INTERVAL_MS` (2 segundos) y envía hasta `PUBLISH_BATCH_SIZE` mensajes cada vez (100). Cada mensaje se envía como mensaje persistente con el tipo de contenido `application/json`, la propiedad `message-id` con su `uuid`, la propiedad `type` y una cabecera `type` con su clave de enrutamiento y, cuando el servicio firma, las cabeceras `x-signature-key` y `x-signature`. Ningún evento ocupa más de `EVENT_MAX_BYTES` (1 MiB por defecto). Pueden ejecutarse varios publishers a la vez; cada fila de la bandeja de salida la envía uno de ellos.

## Alertas para los operadores

`notification_generated` comunica que un trabajo en segundo plano terminó en `FAILED` tras su último intento:

```json
{
  "uuid": "d7e68b43-ff07-4470-8a5d-d7d27d27bf84",
  "fired_at": "2026-12-11T09:40:02.000Z",
  "notification": {
    "kind": "file_manager_job_failed",
    "severity": "error",
    "details_version": 1,
    "details": {
      "job_type": "UPLOAD_VERIFICATION",
      "file_uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e",
      "reason_code": "retries_exhausted",
      "attempts": 10
    }
  }
}
```

`details` nombra el tipo del trabajo, el `file_uuid` o el `task_uuid` cuando el trabajo lo tiene, y los intentos gastados. Diríjalo a quien opera el servicio. Véase [Operación](page:guides/operations).

## Firmar y comprobar los mensajes

La firma y el sellado son opcionales y están desactivados por defecto. [Seguridad](page:concepts/security) explica contra qué protege cada capa; esta sección muestra cómo activarlas.

Cada servicio que participa tiene dos pares de claves:

| Par de claves | La clave privada, que guarda el servicio | La clave pública, que se entrega a los demás |
|---|---|---|
| Firma, Ed25519 | `EVENT_SIGNING_KEY_FILE`: firma lo que publica el servicio | `EVENT_TRUSTED_KEYS_FILE` de los servicios que toman sus mensajes |
| Cifrado, X25519 | `EVENT_ENCRYPTION_KEY_FILE`: abre los campos sellados para el servicio | `EVENT_RECIPIENT_KEYS_FILE` de los servicios que sellan campos para él |

### Paso a paso

1. Cree las claves del servicio. El comando no escribe nada en ningún sitio; solo imprime. `--namespace` es el `EVENT_NAMESPACE` del servicio.

   ```bash
   docker run --rm ghcr.io/didactika/file-manager-service:1.0.0 node dist/main.keys.js --event-keys --namespace file-manager
   ```

   Sin `--types`, la clave puede firmar `file-manager.*`, que es todo lo que publica este servicio. Imprime cuatro partes:

   ```text
   EVENT_SIGNING_KEY_FILE of file-manager (keep it secret):
   -----BEGIN PRIVATE KEY-----
   MC4CAQAwBQYDK2VwBCIEI…
   -----END PRIVATE KEY-----

   Entry for the EVENT_TRUSTED_KEYS_FILE of the services that take its messages (fingerprint a8d36fd8…):
   {
     "name": "file-manager",
     "public_key": "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEA…\n-----END PUBLIC KEY-----\n",
     "types": [
       "file-manager.*"
     ]
   }

   EVENT_ENCRYPTION_KEY_FILE of file-manager (keep it secret):
   -----BEGIN PRIVATE KEY-----
   MC4CAQAwBQYDK2VuBCIEI…
   -----END PRIVATE KEY-----

   Entry for the EVENT_RECIPIENT_KEYS_FILE of the services that seal fields for it (fingerprint c4d81f36…):
   {
     "namespace": "file-manager",
     "public_key": "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VuAyEA…\n-----END PUBLIC KEY-----\n"
   }
   ```

2. Ponga cada parte en su sitio:

   | Parte impresa | Dónde va |
   |---|---|
   | La clave privada de firma | Un archivo propio a partir de un secreto de la plataforma, como `/run/secrets/file-manager/event-signing.pem`. `EVENT_SIGNING_KEY_FILE` apunta a él en `api`, `worker` y `subscriber`, que escriben todos en la bandeja de salida |
   | La entrada para `EVENT_TRUSTED_KEYS_FILE` | El archivo de claves de confianza de cada servicio que consume los eventos o las respuestas de este servicio |
   | La clave privada de cifrado | Otro archivo a partir de un secreto, como `/run/secrets/file-manager/event-encryption.pem`, para el `EVENT_ENCRYPTION_KEY_FILE` del `subscriber` |
   | La entrada para `EVENT_RECIPIENT_KEYS_FILE` | El archivo de claves de destinatarios de los servicios que sellan campos para este |

3. Reúna las entradas de los solicitantes. El archivo de claves de confianza de este servicio enumera la clave de firma de cada servicio que envía órdenes, con las órdenes que puede enviar:

   ```json
   {
     "keys": [
       { "name": "example-requester", "public_key": "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAq3Vx…\n-----END PUBLIC KEY-----\n", "types": ["file-manager.issue_read_grant", "file-manager.store_attachment", "file-manager.read_attachment"] }
     ]
   }
   ```

   El archivo de claves de destinatarios contiene la clave de cifrado de cada solicitante, para que la dirección de `read_grant_issued` se selle para él:

   ```json
   {
     "keys": [
       { "namespace": "example-requester", "public_key": "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VuAyEAf2Hc…\n-----END PUBLIC KEY-----\n" }
     ]
   }
   ```

   El `namespace` de cada entrada debe ser igual al `requester` que el servicio escribe en sus órdenes. Cuando un espacio de nombres aparece más de una vez, se usa la primera entrada.

4. Fije las variables y reinicie `api`, `worker` y `subscriber`. Empiece comprobando sin rechazar las órdenes sin firmar:

   ```bash
   EVENT_SIGNING_KEY_FILE=/run/secrets/file-manager/event-signing.pem
   EVENT_SIGNATURE_CHECK=verify
   EVENT_TRUSTED_KEYS_FILE=/run/secrets/file-manager/event-trusted-keys.json
   EVENT_ENCRYPTION_KEY_FILE=/run/secrets/file-manager/event-encryption.pem
   EVENT_RECIPIENT_KEYS_FILE=/run/secrets/file-manager/event-recipient-keys.json
   ```

5. Lea el registro del `subscriber`: una orden rechazada se registra como `Rejected the message <type> <id>: <reason>`. Cuando todos los solicitantes firmen, fije `EVENT_SIGNATURE_CHECK=require` y reinicie el `subscriber`.

Un `EVENT_SIGNATURE_CHECK` distinto de `off` necesita `EVENT_TRUSTED_KEYS_FILE`, y `EVENT_ENCRYPTION_CHECK=require` necesita `EVENT_ENCRYPTION_KEY_FILE`; sin ellos, los procesos no arrancan. Un archivo indicado pero que falta o está dañado también los detiene. Para cambiar una clave más adelante, siga la rotación de [Seguridad](page:concepts/security).

### Firmar sin el código de este servicio

Un solicitante escrito en otro lenguaje firma así:

| Paso | Cómo |
|---|---|
| Firma | Ed25519 sobre el JSON canónico, con las claves ordenadas en todos los niveles y sin espacios, de `{"message_id", "payload", "type"}`: la propiedad AMQP `message_id`, el cuerpo entero y la propiedad AMQP `type`. Envíela en base64url en `x-signature`, y la huella de la clave en `x-signature-key` |
| Huella | Los primeros 16 bytes del SHA-256 de la clave pública en bruto de 32 bytes, en hexadecimal en minúsculas |

### Ajustes

| Variable | Valor predeterminado | Proceso | Significado |
|---|---|---|---|
| `EVENT_SIGNING_KEY_FILE` | | `api`, `worker`, `subscriber` | Clave privada Ed25519 que firma lo que el servicio escribe en su bandeja de salida |
| `EVENT_SIGNATURE_CHECK` | `off` | `subscriber` | `off`, `verify` o `require`: cómo se comprueban las firmas de las órdenes |
| `EVENT_TRUSTED_KEYS_FILE` | | `subscriber` | Claves públicas de confianza y los tipos que cada una puede firmar |
| `EVENT_RECIPIENT_KEYS_FILE` | | `worker` | Claves públicas de los solicitantes para los que se sella `grant.url`, por espacio de nombres |
| `EVENT_ENCRYPTION_KEY_FILE` | | `subscriber` | Claves privadas X25519 que abren los campos sellados para este servicio |
| `EVENT_ENCRYPTION_CHECK` | `off` | `subscriber` | `require` rechaza una orden cuyos campos que se esperaban sellados llegaron en claro; las órdenes de este servicio no tienen ninguno |

La `api`, el `worker` y el `subscriber` validan estas seis variables y cargan al arrancar los archivos que indican; la tabla dice qué proceso actúa con cada una. Todas las variables se describen en [Variables de entorno](page:reference/environment-variables).
