---
title: Events
summary: Every event the service publishes and every order it takes on the bus, with routing key, when it is sent, its fields and an example.
order: 30
---

This page lists every message of the service on the bus. The [AsyncAPI document](asset:api/asyncapi.yaml) is the contract. [Events and orders](page:guides/events-and-orders) shows how to use them.

## Conventions

| Topic | Rule |
|---|---|
| Routing key | `<EVENT_NAMESPACE>.<name>`, `file-manager.<name>` by default, on the topic exchange `EVENT_EXCHANGE` (`events`). The AMQP property `type` holds the same value |
| Properties | `message_id` is the `uuid` of the message; content type `application/json`; persistent; headers `type` and, when signed, `x-signature-key` and `x-signature` |
| Envelope | `uuid`, the identifier of the message, and `fired_at`, when it happened in ISO 8601 UTC with milliseconds, by the clock of the process that wrote it. Domain objects follow, in snake_case |
| Library | `{ "provider", "external_id" }`: the module of its provider and what identifies the library there, which are also its address in the API, `/v1/libraries/{provider}/{external_id}` |
| File reference | `{ "uuid", "library" }` |
| File sheet | `uuid`, `library`, `folder`, `name`, `media_type`, `size_bytes`, `metadata` and, only once the provider has told it of an audio or a video, `media` with `duration_seconds` |
| Attachment reference | `kind`, `key`, `language`, `origin` |
| Size | At most `EVENT_MAX_BYTES` (1 MiB) |
| Order | None between messages is agreed; compare `fired_at` |
| Content | No message carries the content of a file or attachment, a credential, or an address of a provider |

## Summary

| Routing key | Kind | Sent when |
|---|---|---|
| `file-manager.library_registered` | Event | A library is registered |
| `file-manager.library_updated` | Event | A library is renamed |
| `file-manager.library_removed` | Event | A library is removed |
| `file-manager.file_created` | Event | A file is created |
| `file-manager.file_imported` | Event | A synchronisation found a file that was already at the provider |
| `file-manager.file_available` | Event | Its content can be read |
| `file-manager.file_updated` | Event | Its sheet changed |
| `file-manager.file_deleted` | Event | It was deleted |
| `file-manager.file_failed` | Event | Its provider refused or gave up its content |
| `file-manager.file_expired` | Event | Its content did not arrive in time |
| `file-manager.attachment_stored` | Event | An attachment was stored, or a `store_attachment` was done |
| `file-manager.attachment_removed` | Event | An attachment was removed |
| `file-manager.library_synchronised` | Event | A synchronisation finished |
| `file-manager.notification_generated` | Event | A job ended `FAILED`, a synchronisation held its removals back, or an answer cannot be delivered |
| `file-manager.issue_read_grant` | Order taken | |
| `file-manager.read_grant_issued` | Event, answer | The grant was issued |
| `file-manager.read_grant_refused` | Event, answer | It was not |
| `file-manager.revoke_read_grant` | Order taken | |
| `file-manager.read_grant_revoked` | Event, answer | The grants were revoked |
| `file-manager.read_grant_revocation_refused` | Event, answer | None was |
| `file-manager.store_attachment` | Order taken | |
| `file-manager.attachment_refused` | Event, answer | The attachment was not stored |
| `file-manager.read_attachment` | Order taken | |
| `file-manager.attachment_read` | Event, answer | The attachment, with its content |
| `file-manager.attachment_read_refused` | Event, answer | It was not read |

## Events published

### `file-manager.library_registered`

A library was registered. `library` carries `provider`, `external_id`, `name` and `capabilities`; never credentials, nor the settings of the block of the provider.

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

A library was renamed. `changes` holds only what changed; in this version, `name`. A change of settings publishes nothing.

```json
{
  "uuid": "0723d178-1304-4a76-a9cf-140038e15d7a",
  "fired_at": "2026-12-11T08:05:00.000Z",
  "library": { "provider": "bunny-stream", "external_id": "100001" },
  "changes": { "name": "Example library 2026" }
}
```

### `file-manager.library_removed`

A library was removed from the service. No `file_deleted` is published for its files; their content stays at the provider.

```json
{
  "uuid": "20f361d6-d3f9-4fdf-a5dd-ea094708f9ca",
  "fired_at": "2026-12-11T18:00:00.000Z",
  "library": { "provider": "bunny-stream", "external_id": "100001" }
}
```

### `file-manager.file_created`

A file exists and its content has not arrived: it was created through the API. `file` is the sheet. A file found by a synchronisation publishes `file_imported` instead.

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

A synchronisation found a file that was already at the provider, and the service now knows it. It is published instead of `file_created` and `file_available`, so that whoever acts on new files does not take a whole catalogue for new. A file imported as `pending_upload` or `processing` publishes `file_available` later, when its content is ready, or `file_failed` or `file_expired`.

| Field | Meaning |
|---|---|
| `file` | The sheet, with `status`: `pending_upload`, `processing`, `available` or `failed` |
| `renditions` | Up to 16, as the provider listed them; empty unless the file is `available` |
| `attachments` | The attachment references of the file |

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

The content is at the provider and can be read. It follows the upload through the service, a signed notice, the check of the worker, a refresh, or a synchronisation that finds ready a file the service already knew as `pending_upload` or `processing`, or as `failed` because the provider had given up preparing it; the state is always read from the provider first, and the renditions before anything is written: a file is never announced without them.

| Field | Meaning |
|---|---|
| `file` | The sheet |
| `renditions` | Up to 16: `key`, `kind`, `has_audio`, `has_video`, `size_bytes`, read from the provider when published |
| `attachments` | The attachment references of the file |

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

Something of the sheet changed: `name`, `folder` or `metadata` through the API, or `size_bytes` or `media` from the provider for an available file. `changes` holds only those fields, each with its whole new value.

```json
{
  "uuid": "39ce9dbf-6d13-474d-b733-92aaec49cf44",
  "fired_at": "2026-12-11T09:00:40.200Z",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "library": { "provider": "bunny-stream", "external_id": "100001" } },
  "changes": { "size_bytes": 734003200, "media": { "duration_seconds": 3605.2 } }
}
```

### `file-manager.file_deleted`

The file was deleted, at the provider too: through the API, a batch, or because the provider no longer has it.

```json
{
  "uuid": "c9c0ccbc-efa4-4964-8a38-2834ab2f90b8",
  "fired_at": "2026-12-11T09:03:09.000Z",
  "file": { "uuid": "287c8838-4a49-47bc-9ac3-f7ef3efdd169", "library": { "provider": "bunny-stream", "external_id": "100001" } }
}
```

### `file-manager.file_failed`

The provider refused the content of the file or gave up preparing it. Published once; the service does not try again. A file with `provider_processing_failed` publishes `file_available` later if its provider prepares it after all, such as a video encoded again; one with `upload_rejected` never does. `failure.reason_code` is `provider_processing_failed` or `upload_rejected`.

```json
{
  "uuid": "2f4a6c8e-0b1d-4e3f-a5b7-c9d1e3f5a7b9",
  "fired_at": "2026-12-11T09:20:00.000Z",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "library": { "provider": "bunny-stream", "external_id": "100001" }, "folder": "courses/2026", "name": "Lesson 01", "media_type": "video/mp4", "size_bytes": 734003200, "metadata": { "unit": "01" } },
  "failure": { "reason_code": "provider_processing_failed", "message": "The provider could not prepare the content." }
}
```

### `file-manager.file_expired`

The content of the file did not arrive before its `expires_at`, `UPLOAD_VERIFICATION_MAX_HOURS` after its creation. Published once; what the provider reserved for it was removed.

```json
{
  "uuid": "8b0d2f4a-6c8e-4a1b-9d3f-5a7c9e1b3d5f",
  "fired_at": "2026-12-13T09:00:05.000Z",
  "file": { "uuid": "3f2e1d0c-9b8a-4c7d-8e6f-5a4b3c2d1e0f", "library": { "provider": "bunny-stream", "external_id": "100001" } },
  "expired_at": "2026-12-13T08:58:00.000Z"
}
```

### `file-manager.attachment_stored`

An attachment was stored or replaced. Through the API it is published only when its fingerprint, origin or language changed. As the answer to `store_attachment` it is always published, carries `request` and `requester`, and its `uuid` is derived from the `uuid` of the order.

| Field | Meaning |
|---|---|
| `file` | The file reference |
| `attachment` | `kind`, `key`, `language`, `origin`, `sha256` |
| `request`, `requester` | Only when it answers an order: `{ "uuid", "reference" }` and the namespace of the requester |

```json
{
  "uuid": "56c5b9a4-8c35-43b5-8a1d-a3a8a3a0135a",
  "fired_at": "2026-12-11T09:02:18.300Z",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "library": { "provider": "bunny-stream", "external_id": "100001" } },
  "attachment": { "kind": "caption", "key": "es-auto", "language": "es", "origin": "generated", "sha256": "3f92e7c96a4e84bde28073ba683eeb359d577a8d07e0cc2f1326952424791776" }
}
```

### `file-manager.attachment_removed`

An attachment was removed. `attachment` is the reference.

```json
{
  "uuid": "53334719-ab8b-4344-a3b6-2f7027cd6632",
  "fired_at": "2026-12-11T10:15:00.000Z",
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "library": { "provider": "bunny-stream", "external_id": "100001" } },
  "attachment": { "kind": "caption", "key": "en-auto", "language": "en", "origin": "generated" }
}
```

### `file-manager.library_synchronised`

A synchronisation finished, asked for through the API or started by the scheduler. The events of each file that really differed are published on their own. `task.outcome` is `clean`, `partial` or `withheld`, as the task says.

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

Something an operator has to look at. Three kinds: `file_manager_job_failed`, a background job ended `FAILED` after its last attempt; `library_sync_deletions_withheld` (`details_version` 2), a synchronisation held back the removal of the files not listed, with `reason` `empty_listing`, `over_percent` or `confirmations_exhausted`, `files_not_listed`, `files`, `max_delete_percent` and `max_confirmations`; `order_answer_undeliverable`, the broker returned an answer to an order `OUTBOX_ANSWER_ALERT_ATTEMPTS` times because no queue takes it, with `answer_uuid`, `answer_type`, `attempts` and `error`. The fields below are those of the first kind.

| Field | Meaning |
|---|---|
| `notification.kind` | `file_manager_job_failed` |
| `notification.severity` | `error` |
| `notification.details_version` | `1` |
| `notification.details` | `job_type`; `file_uuid` or `task_uuid` when the job has one; `reason_code` (`retries_exhausted`); `attempts` |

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

## Orders taken

Orders are read from `ORDER_QUEUE` (`file-manager.orders`). Each names:

| Field | Required | Meaning |
|---|---|---|
| `uuid`, `fired_at` | Yes | The envelope. One answer per `uuid` |
| `request.uuid` | Yes | Chosen by the requester; given back in the answer |
| `request.reference` | No | Text of the requester, at most 200 characters, given back unchanged |
| `requester` | Yes | The `EVENT_NAMESPACE` of the requester: lowercase letters, digits, `.`, `_` and `-`, at most 64 characters |
| `file.uuid` | Yes, except in `revoke_read_grant` | The file |

An order that does not follow its schema is acknowledged, logged and answered at once with its refusal and `invalid_order`, when it still names `uuid`, `request.uuid`, `requester` and `file.uuid` (only the first three for `revoke_read_grant`); a `store_attachment` whose only fault is its `attachment` is refused with `invalid_attachment`. An order that names none of them cannot be answered and is only logged. The orders of a requester reach only the libraries `ORDER_REQUESTER_LIBRARIES` gives it: a file of another library is `file_not_found`.

### `file-manager.issue_read_grant`

Issue a read grant of the file for the requester.

| Field | Required | Meaning |
|---|---|---|
| `rendition` | Yes | `original`, the key of a rendition, or `audio`: the lightest rendition with audio that can be read now. 1 to 120 characters |
| `expires_in_seconds` | No | At least 60; capped at, and by default, `READ_GRANT_MAX_SECONDS` |
| `max_uses` | No | 1 to 1,000,000, or `null` for no limit |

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

Answered by `read_grant_issued` or `read_grant_refused`.

### `file-manager.revoke_read_grant`

Revoke read grants the requester was issued, when it no longer needs them.

| Field | Required | Meaning |
|---|---|---|
| `grant.uuid` or `grants[].uuid` | One of the two | One grant, or 1 to 100 grants, as `read_grant_issued` gave them |

```json
{
  "uuid": "1f6b2c8d-4e3a-4b5c-9d7e-0a1b2c3d4e5f",
  "fired_at": "2026-12-11T11:30:00.000Z",
  "request": { "uuid": "7c2e9a4b-1d3f-4e5a-8b6c-9d0e1f2a3b4c", "reference": "unit-01" },
  "requester": "example-requester",
  "grants": [{ "uuid": "16f551b8-fd40-4468-b1b8-5e6febafb31f" }, { "uuid": "0603c21c-3f34-46c8-9f74-83acad2f4bf7" }]
}
```

Only the grants an `issue_read_grant` of the same `requester` issued, signed by the same key (or unsigned when that one was), of files in the libraries `ORDER_REQUESTER_LIBRARIES` gives the requester, are revoked. Any other grant, a grant created through the API, or one that no longer exists, is not found. A grant revoked already keeps the instant of its first revocation. Answered by `read_grant_revoked` or `read_grant_revocation_refused`.

### `file-manager.store_attachment`

Store an attachment of the file for the requester.

| Field | Required | Meaning |
|---|---|---|
| `attachment` | Yes | `kind`, `key`, `media_type` and `content` required; `label`, `language`, `origin`, `encoding` optional; no other field. At most 5 MiB once decoded |
| `replace` | Yes | `always`, `generated_only` or `never` |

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

Answered by `attachment_stored` or `attachment_refused`.

### `file-manager.read_attachment`

Read an attachment of the file for the requester, with its content in the answer.

| Field | Required | Meaning |
|---|---|---|
| `attachment.kind` | Yes | The kind of the attachment |
| `attachment.key` or `attachment.language` | One of the two | The exact attachment, or the one in that language: the same tag first, whatever its case, then the same primary subtag (`es` finds `es-MX`); the first by key when several match |
| `attachment.origin` | No | `manual` or `generated`: only attachments of that origin match |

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

Answered by `attachment_read` or `attachment_read_refused`. The content travels in the answer, so it must be text in UTF-8 of at most 1 MiB, and the whole answer must fit in `EVENT_MAX_BYTES`.

## Answers

Every answer carries `request` (`uuid` and `reference`, `null` when the order had none) and `requester` as the order gave them, and `file.uuid` (except the answers to `revoke_read_grant`, which name grants). Its `uuid` is derived from the `uuid` of the order, so an order is answered once however often it is delivered or its job runs; the service keeps that it answered in `operations.order_answer`, beyond the life of the message. An answer carries the header `x-file-manager-answer: true`: the publisher keeps it while no queue takes it, retrying every `OUTBOX_ORDER_RETRY_MS`, and never settles it as a fact nobody listens to.

### `file-manager.read_grant_issued`

| Field | Meaning |
|---|---|
| `grant.uuid` | The grant, derived from the order |
| `grant.rendition` | The rendition it reads; for `audio`, the key of the one chosen |
| `grant.url` | The address, or `sealed:v1:<fingerprint>:<data>` sealed for the requester |
| `grant.expires_at` | When it stops working |
| `grant.max_uses` | Uses allowed, or `null` |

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

`failure` holds `reason_code`, `message` (for people) and `retryable`.

| `reason_code` | Retryable |
|---|---|
| `file_not_found` | No |
| `file_not_available` | Yes |
| `no_audio` | No |
| `rendition_not_found` | No |
| `retries_exhausted` | Yes |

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

| Field | Meaning |
|---|---|
| `grants[].uuid` | A grant revoked, by this order or before it |
| `grants[].revoked_at` | When it was first revoked, by the clock of the database |
| `not_found` | The grants named that were not revoked: not the requester's, or no longer there |

Binding a queue to this answer, or to `file-manager.read_grant_revocation_refused`, is optional: one that no queue takes counts as published.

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

`grants` lists the grants named, as far as they could be read; `failure` as above.

| `reason_code` | Retryable | Meaning |
|---|---|---|
| `grant_not_found` | No | None of the grants named was issued to the requester, or they no longer exist |
| `invalid_order` | No | The order does not follow its schema, for example it names `grant` and `grants` |
| `retries_exhausted` | Yes | The order failed every attempt |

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

`attachment` holds `kind` and `key`; `failure` as above.

| `reason_code` | Retryable |
|---|---|
| `manual_exists` | No |
| `exists` | No |
| `superseded` | No |
| `file_not_found` | No |
| `invalid_attachment` | No |
| `retries_exhausted` | Yes |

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

`attachment_stored`, the other answer to `store_attachment`, is described above.

### `file-manager.attachment_read`

`attachment` is the whole sheet of the attachment read; `content` its content as text.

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

`attachment` is what the order named; `failure` as above.

| `reason_code` | Retryable |
|---|---|
| `attachment_not_found` | No |
| `attachment_too_large` | No |
| `attachment_not_text` | No |
| `file_not_found` | No |
| `retries_exhausted` | Yes |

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
