---
title: Events and orders
summary: How to listen to the events of the service and how to ask it for read grants and attachments through the message bus, with the routing keys, a full example of each message, the rules on ordering and repetition, the alerts for operators and how to sign and check the messages.
order: 90
---

Besides its HTTP API, the service speaks through a RabbitMQ message bus. It publishes *events*, messages that tell what happened to its libraries, files and attachments, and it takes three *orders*, messages that ask it to do something: `issue_read_grant`, `store_attachment` and `read_attachment`. With them, another service can react to new files, read them and store attachments without ever calling the API.

[Reference: events](page:reference/events) lists every field of every message; the [AsyncAPI document](asset:api/asyncapi.yaml) is the contract.

## What you need

| What | Where |
|---|---|
| A RabbitMQ broker | `RABBITMQ_URL` of the publisher and the subscriber. Use `amqps` |
| Events switched on | `EVENTS_ENABLED=true` in the `api`, the `worker` and the `subscriber`, which write to the outbox |
| The `publisher` running | It sends the events |
| The `subscriber` running | It takes the orders. Not needed if you only listen to events |
| The exchange | `EVENT_EXCHANGE`, a topic exchange, `events` by default |
| The namespace | `EVENT_NAMESPACE`, `file-manager` by default: the first part of every routing key of this service |

With Docker Compose, the `events` profile starts the broker, the publisher and the subscriber; see [Installation](page:getting-started/installation).

## Routing keys

Every message travels on the exchange with the routing key `<namespace>.<name>`, and its AMQP property `type` holds the same value. With the defaults:

| Routing key | Kind | Sent by | When |
|---|---|---|---|
| `file-manager.library_registered` | Event | The service | A library was registered |
| `file-manager.library_updated` | Event | The service | A library was renamed |
| `file-manager.library_removed` | Event | The service | A library was removed from the service |
| `file-manager.file_created` | Event | The service | A file exists; its content has not arrived |
| `file-manager.file_available` | Event | The service | Its content is at the provider and can be read |
| `file-manager.file_updated` | Event | The service | Something of the sheet of a file changed |
| `file-manager.file_deleted` | Event | The service | A file was deleted |
| `file-manager.attachment_stored` | Event | The service | An attachment was stored or replaced, or a `store_attachment` was done |
| `file-manager.attachment_removed` | Event | The service | An attachment was removed |
| `file-manager.library_synchronised` | Event | The service | A synchronisation finished |
| `file-manager.notification_generated` | Event | The service | A background job ended in failure; meant for operators |
| `file-manager.issue_read_grant` | Order | You | You want to read a file |
| `file-manager.read_grant_issued` | Event | The service | The answer: the grant |
| `file-manager.read_grant_refused` | Event | The service | The answer: no grant, and why |
| `file-manager.store_attachment` | Order | You | You want to store an attachment |
| `file-manager.read_attachment` | Order | You | You want the content of an attachment, such as a caption written by a person |
| `file-manager.attachment_refused` | Event | The service | The answer: not stored, and why |

Every message is JSON. It starts with `uuid`, the identifier of the message, and `fired_at`, when it happened in ISO 8601 UTC with milliseconds, by the clock of the process that wrote it. The domain objects follow in snake_case. No message carries the content of a file, a credential or an address of a provider.

## Listen to the events

Declare a queue of your own and bind it to the exchange with the exact routing keys you need, for example:

```text
file-manager.file_available
file-manager.file_deleted
```

A file uploaded and later moved publishes, in order of time, `file_created`, `file_available` and `file_updated`:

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

`file_available` carries what a consumer needs to act without asking again: the sheet of the file, with `media` once the provider has told the duration, up to 16 renditions read from the provider when it was published, and the sheets of its attachments. To read the content, ask for a read grant, through the API or with `issue_read_grant`.

```json
{
  "uuid": "d7a0da7f-499a-49b4-8809-f43ed865cccd",
  "fired_at": "2026-12-11T12:10:00.000Z",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "library": { "provider": "bunny-stream", "external_id": "100001" } },
  "changes": { "folder": "courses/2027", "metadata": { "unit": "01", "year": "2027" } }
}
```

`file_updated` carries only the fields that changed, each with its whole new value. `file_deleted` carries only `file.uuid` and `file.library`. [Reference: events](page:reference/events) has an example of every other event.

## Ask for a read grant

Publish on the exchange `events`, with the routing key `file-manager.issue_read_grant`, the AMQP property `type` set to the same value and the property `message_id` set to the `uuid` of the message:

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

| Field | Required | Meaning |
|---|---|---|
| `request.uuid` | Yes | Chosen by you; the answer carries it, so you recognise it |
| `request.reference` | No | Your own text, at most 200 characters, given back unchanged. No secrets or personal data |
| `requester` | Yes | Your `EVENT_NAMESPACE`. The address of the answer is sealed for this namespace when the service has its key |
| `file.uuid` | Yes | The file |
| `rendition` | Yes | `original`, the key of a rendition, or `audio`: the lightest rendition with audio that can be read now, audio-only ones first, then those derived from the original by size or resolution, the original last |
| `expires_in_seconds` | No | At least 60; capped at, and by default, `READ_GRANT_MAX_SECONDS` |
| `max_uses` | No | 1 to 1,000,000; no limit when left out |

The answer is one event. When the grant is issued:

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

`grant.rendition` is the rendition chosen. `grant.url` is the address of the grant, sealed for the requester when `EVENT_RECIPIENT_KEYS_FILE` of the service has its key, or in clear, such as `https://files.example.org/v1/content/…`, when it has not. Every service bound to this routing key sees the event, which is why the address should be sealed. Open it with your `EVENT_ENCRYPTION_KEY_FILE`; see [Security](page:concepts/security).

When no grant can be issued:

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

| `reason_code` | Retryable | Meaning |
|---|---|---|
| `file_not_found` | No | No such file |
| `file_not_available` | No | The file failed or expired. An order for a file whose content has not arrived, or that its provider prepares, is not refused: it waits, every `ORDER_PENDING_RETRY_MS`, and is answered once the grant is issued |
| `invalid_order` | No | The order does not follow its schema |
| `no_audio` | No | No rendition of the file has audio |
| `rendition_not_found` | No | The file has no rendition with that key |
| `retries_exhausted` | Yes | The order failed every attempt, for example because the provider did not answer |

## Give back read grants

When a job that read a file ends, whatever its end, revoke the grants it was issued, so that an address that leaked stops working before it expires. Publish `file-manager.revoke_read_grant` as above, naming one grant in `grant` or up to 100 in `grants`:

```json
{
  "uuid": "1f6b2c8d-4e3a-4b5c-9d7e-0a1b2c3d4e5f",
  "fired_at": "2026-12-11T11:30:00.000Z",
  "request": { "uuid": "7c2e9a4b-1d3f-4e5a-8b6c-9d0e1f2a3b4c", "reference": "unit-01" },
  "requester": "example-requester",
  "grant": { "uuid": "16f551b8-fd40-4468-b1b8-5e6febafb31f" }
}
```

The service revokes only the grants an `issue_read_grant` of the same `requester` issued, signed by the same key (or unsigned when that one was), of files in the libraries `ORDER_REQUESTER_LIBRARIES` gives the requester. A grant revoked already keeps the instant of its first revocation, so sending the order again, or another one naming the same grants, is harmless. The answer lists what was revoked, and in `not_found` what was not:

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

When none of the grants named could be revoked, the answer is `read_grant_revocation_refused` with `grant_not_found`; an order that names both `grant` and `grants`, or neither, is refused with `invalid_order`. Grants issued before this order existed carry no requester and can only be revoked through the API, or left to expire.

## Ask for an attachment to be stored

Publish `file-manager.store_attachment`:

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

`attachment` is the body of `PUT /v1/files/{uuid}/attachments/{kind}/{key}` with its `kind` and `key`, and nothing else. `replace` says what to do when the attachment is already there:

| `replace` | Writes when | Refuses with |
|---|---|---|
| `always` | Always | |
| `generated_only` | There is none, or the one there has `origin: generated` | `manual_exists` |
| `never` | There is none | `exists` |

Whatever `replace` says, the newest order by `fired_at` wins, whatever order the orders arrive in: an attachment keeps when the write it holds was asked for (the `fired_at` of its order, or the moment the API wrote it), and an order asked for before it is refused with `superseded`.

The content holds at most 5 MiB once decoded, and the whole order at most the `EVENT_MAX_BYTES` of the sender. When it is stored, the answer is `attachment_stored`, published even when the content did not change, with the request and the requester:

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

When it is not:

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

| `reason_code` | Retryable | Meaning |
|---|---|---|
| `manual_exists` | No | `replace` was `generated_only` and a person wrote the attachment |
| `exists` | No | `replace` was `never` and there is one |
| `file_not_found` | No | No such file |
| `superseded` | No | The attachment holds a write asked for after this order, by `fired_at` |
| `invalid_attachment` | No | The attachment does not follow its schema (also base64 that is not base64, or text with a NUL character or broken UTF-16), is larger than 5 MiB, or the library cannot keep it, such as a kind other than `caption` in Bunny Stream; `message` says which |
| `retries_exhausted` | Yes | The order failed every attempt |

## What happens to an order

| Situation | What happens |
|---|---|
| The order is valid | The subscriber stores it through the inbox and queues one job for it; the worker runs it and publishes the answer in the same transaction as the work |
| The same message is delivered twice | The inbox recognises its `message_id`, and the job and the answer are named after the `uuid` of the order: it is run and answered once |
| The message does not follow its schema | It is acknowledged, never retried, and answered at once with its refusal and `invalid_order` when it names `uuid`, `request.uuid`, `requester` and `file.uuid` (only the first three for `revoke_read_grant`); otherwise it is only logged as `Ignored the order <type> <id>: <problem>` |
| A `store_attachment` whose only fault is its `attachment` | It is answered at once with `attachment_refused` and `invalid_attachment`, so you learn why |
| It carries fields this version does not know, at any level but inside `attachment` | They are left out and the order is taken, so that a sender may add a field before the service reads it |
| A text has a NUL character or broken UTF-16, which the database cannot keep | The inbox keeps it with those characters replaced, so it is never taken back for ever, and it is answered once with `invalid_order` (`invalid_attachment` inside `attachment`); the answer gives back at most 200 characters of `reference`, with those characters replaced by U+FFFD |
| Its signature or a sealed field does not pass the checks | It is acknowledged and logged as rejected, never retried, and nothing answers it |
| It cannot be stored, for example because the database does not answer | It goes to `ORDER_RETRY_QUEUE` (`<ORDER_QUEUE>.retry` by default) and comes back after `ORDER_RETRY_DELAY_MS` (10 seconds). After `ORDER_MAX_ATTEMPTS` (5) it goes to `ORDER_DEAD_LETTER_QUEUE` (`<ORDER_QUEUE>.dead` by default) |
| Its job fails, for example because the provider is down | It is tried again with growing waits; when its attempts run out, the answer is a refusal with `retries_exhausted` |

The subscriber reads from `ORDER_QUEUE` (`file-manager.orders` by default), bound to the exchange with one exact routing key per order, taking up to `ORDER_PREFETCH` messages at once (16). Messages of any other type on that queue are ignored. The jobs of orders go before the other background work of the worker.

An order acts in the name of `order:<requester>`, or of the key that signed it when signatures are checked, with only the scopes it needs (`files:read`, plus `grants:create` for `issue_read_grant` and `revoke_read_grant`, or `attachments:write` for `store_attachment`), on the libraries `ORDER_REQUESTER_LIBRARIES` gives its requester; without that variable, on every library. It is written to the audit log like a call to the API. A deployed subscriber does not start with `EVENT_SIGNATURE_CHECK=off` unless `EVENT_SIGNATURE_CHECK_OFF_ACCEPTED=true`.

The answer is kept in the outbox, marked as an answer, until a queue of the requester takes it: it is never settled as a fact nobody listens to. The answers to `revoke_read_grant` are the exception: the grants are revoked already and nobody waits for them, so one that no queue takes counts as published and raises no notice. After `OUTBOX_ANSWER_ALERT_ATTEMPTS` returns of the broker, `notification_generated` (`order_answer_undeliverable`) says so.

## Ordering and repetition

- **No order between messages is agreed.** Events may arrive in another order than they happened; a `file_updated` may arrive before the `file_available` of the same file. Keep the state of each file by `file.uuid` and compare `fired_at`: apply only what is newer.
- **Repetition.** An event may be delivered more than once. Its `uuid` identifies it: skip one you have already handled.
- **One answer per order.** Each order message gets exactly one answer, whose `uuid` is derived from the `uuid` of the order. Two order messages with different `uuid`s are two orders, even with the same `request.uuid`.
- **An event exists if and only if its change was saved.** Events are written to the outbox in the same transaction as the change, and the publisher sends them afterwards. If the broker is down, they wait in the outbox.

The publisher reads the outbox every `PUBLISH_INTERVAL_MS` (2 seconds) and sends up to `PUBLISH_BATCH_SIZE` messages at a time (100). Each message is sent as a persistent message with the content type `application/json`, the property `message-id` set to its `uuid`, the property `type` and a header `type` with its routing key, and, when the service signs, the headers `x-signature-key` and `x-signature`. No event is larger than `EVENT_MAX_BYTES` (1 MiB by default). Several publishers can run together; each row of the outbox is sent by one of them.

## Alerts for operators

`notification_generated` tells that a background job ended `FAILED` after its last attempt:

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

`details` names the type of the job, the `file_uuid` or `task_uuid` when the job has one, and the attempts spent. Route it to whoever runs the service. See [Operations](page:guides/operations).

## Sign and check the messages

Signing and sealing are optional and off by default. [Security](page:concepts/security) explains what each layer protects against; this section shows how to turn them on.

Every service that takes part has two key pairs:

| Key pair | The private key, kept by the service | The public key, given to the others |
|---|---|---|
| Signing, Ed25519 | `EVENT_SIGNING_KEY_FILE`: signs what the service publishes | `EVENT_TRUSTED_KEYS_FILE` of the services that take its messages |
| Encryption, X25519 | `EVENT_ENCRYPTION_KEY_FILE`: opens the fields sealed for the service | `EVENT_RECIPIENT_KEYS_FILE` of the services that seal fields for it |

### Step by step

1. Create the keys of the service. The command writes nothing anywhere; it only prints. `--namespace` is the `EVENT_NAMESPACE` of the service.

   ```bash
   docker run --rm ghcr.io/didactika/file-manager-service:1.0.0 node dist/main.keys.js --event-keys --namespace file-manager
   ```

   Without `--types`, the key may sign `file-manager.*`, which is everything this service publishes. It prints four parts:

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

2. Put each part in its place:

   | Printed part | Where it goes |
   |---|---|
   | The signing private key | A file of its own from a secret of the platform, such as `/run/secrets/file-manager/event-signing.pem`. `EVENT_SIGNING_KEY_FILE` points at it in `api`, `worker` and `subscriber`, which all write to the outbox |
   | The entry for `EVENT_TRUSTED_KEYS_FILE` | The trusted keys file of every service that consumes the events or answers of this service |
   | The encryption private key | Another file from a secret, such as `/run/secrets/file-manager/event-encryption.pem`, for `EVENT_ENCRYPTION_KEY_FILE` of the `subscriber` |
   | The entry for `EVENT_RECIPIENT_KEYS_FILE` | The recipient keys file of the services that seal fields for this one |

3. Collect the entries of the requesters. The trusted keys file of this service lists the signing key of each service that sends orders, with the orders it may send:

   ```json
   {
     "keys": [
       { "name": "example-requester", "public_key": "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAq3Vx…\n-----END PUBLIC KEY-----\n", "types": ["file-manager.issue_read_grant", "file-manager.store_attachment", "file-manager.read_attachment"] }
     ]
   }
   ```

   The recipient keys file holds the encryption key of each requester, so that the address of `read_grant_issued` is sealed for it:

   ```json
   {
     "keys": [
       { "namespace": "example-requester", "public_key": "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VuAyEAf2Hc…\n-----END PUBLIC KEY-----\n" }
     ]
   }
   ```

   The `namespace` of each entry must equal the `requester` the service writes in its orders. When a namespace appears more than once, the first entry is used.

4. Set the variables and restart `api`, `worker` and `subscriber`. Start by checking without refusing unsigned orders:

   ```bash
   EVENT_SIGNING_KEY_FILE=/run/secrets/file-manager/event-signing.pem
   EVENT_SIGNATURE_CHECK=verify
   EVENT_TRUSTED_KEYS_FILE=/run/secrets/file-manager/event-trusted-keys.json
   EVENT_ENCRYPTION_KEY_FILE=/run/secrets/file-manager/event-encryption.pem
   EVENT_RECIPIENT_KEYS_FILE=/run/secrets/file-manager/event-recipient-keys.json
   ```

5. Read the log of the subscriber: a refused order is logged as `Rejected the message <type> <id>: <reason>`. Once every requester signs, set `EVENT_SIGNATURE_CHECK=require` and restart the subscriber.

`EVENT_SIGNATURE_CHECK` other than `off` needs `EVENT_TRUSTED_KEYS_FILE`, and `EVENT_ENCRYPTION_CHECK=require` needs `EVENT_ENCRYPTION_KEY_FILE`; without them the processes do not start. A file that is named but missing or broken stops them too. To change a key later, follow the rotation in [Security](page:concepts/security).

### Signing without this service's code

A requester written in another language signs as follows:

| Step | How |
|---|---|
| Signature | Ed25519 over the canonical JSON, keys sorted at every level and no spaces, of `{"message_id", "payload", "type"}`: the AMQP property `message_id`, the whole body and the AMQP property `type`. Send it in base64url in `x-signature`, and the fingerprint of the key in `x-signature-key` |
| Fingerprint | The first 16 bytes of the SHA-256 of the raw 32-byte public key, in lower-case hexadecimal |

### Settings

| Variable | Default | Process | Meaning |
|---|---|---|---|
| `EVENT_SIGNING_KEY_FILE` | | `api`, `worker`, `subscriber` | Ed25519 private key that signs what the service writes to its outbox |
| `EVENT_SIGNATURE_CHECK` | `off` | `subscriber` | `off`, `verify` or `require`: how the signatures of the orders are checked |
| `EVENT_TRUSTED_KEYS_FILE` | | `subscriber` | Trusted public keys and the types each may sign |
| `EVENT_RECIPIENT_KEYS_FILE` | | `worker` | Public keys of the requesters that `grant.url` is sealed for, by namespace |
| `EVENT_ENCRYPTION_KEY_FILE` | | `subscriber` | X25519 private keys that open fields sealed for this service |
| `EVENT_ENCRYPTION_CHECK` | `off` | `subscriber` | `require` rejects an order whose expected sealed fields came in clear; the orders of this service have none |

The `api`, the `worker` and the `subscriber` all validate these six variables and load the files they name at start-up; the table says which process acts on each. Every variable is described in [Environment variables](page:reference/environment-variables).
