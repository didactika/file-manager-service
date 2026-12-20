---
title: Read a file
summary: How to read the record of a file and its renditions, create a read grant for a rendition, read the content with it, revoke it, and what each answer means.
order: 40
---

Reading a file is two things: reading its record, which the service answers from its own database, and reading its content, which is at the provider and is reached through a *read grant*. This guide does both. [Grants](page:concepts/grants) explains how grants work.

```bash
export FM=https://files.example.org
export AUTH="authorization: Bearer fmk_ingest.…"
```

## Read the record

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

`include` takes `renditions`, `attachments` or both, separated by commas. Without it, the answer has neither and costs no call to the provider. With `renditions`, the service asks the provider at that moment: renditions are not stored. The `provider` block is whatever the module shows; here, Bunny's status (`4` is encoded), its resolutions and whether MP4 copies exist.

| Module | Renditions |
|---|---|
| Every object store | `original` only |
| `bunny-stream` | `original`, plus `play_<resolution>` for each resolution when the library keeps MP4 copies |

The `original` rendition says it has audio when the media type starts with `audio/` or `video/`, and video when it starts with `video/`.

To read many records at once, `POST /v1/files/batch/get` with up to 500 `uuid`s; see [Organise files](page:guides/organise-files).

## Create a read grant

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST \
  $FM/v1/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e/grants \
  -d '{ "rendition": "play_720p", "expires_in_seconds": 21600, "max_uses": 20 }'
```

| Field | Default | Meaning |
|---|---|---|
| `rendition` | `original` | The key of a rendition the file has |
| `expires_in_seconds` | `READ_GRANT_MAX_SECONDS` | How long the grant works, at least 60 seconds. More than `READ_GRANT_MAX_SECONDS` is cut to it |
| `max_uses` | `null`, no limit | How many reads it allows, from 1 to 1,000,000 |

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

The answer is `201`. The `url` is shown only here: the service keeps only the fingerprint of its token. Keep the `uuid` to revoke the grant later. The body may be empty (`{}`) for the original, for as long as the deployment allows, without a limit of uses.

The grant needs `grants:create`, and the file must be `available`; one `pending_upload`, `processing`, `failed` or `expired` answers `409 file_not_available`. An order `issue_read_grant`, on the other hand, waits for a file whose content is still arriving. A rendition the file does not have answers `404 not_found`.

## Read the content

Give the `url` to whoever must read the file. It needs no credential:

```bash
curl -L -o lesson-01-720p.mp4 "https://files.example.org/v1/content/l2ObDTyviJdVwMfE7qxNF0KI1PiZWx91X7ZySamEJu8"
```

| Answer | When | What the reader does |
|---|---|---|
| `302 Found` with `Location` | The module can sign an address: S3, Google Cloud Storage, Azure, Bunny Stream, and Bunny Storage with a pull zone and a token key | Follows the address, valid for `READ_URL_SECONDS` (five minutes); it may ask the provider for ranges |
| `200 OK` with the content | The module cannot sign: local disk, WebDAV, Bunny Storage without a token key | Reads the stream; `content-type` is the media type the provider gives, and `content-length` is set when known |

Each `GET` of the address spends one use, whether it redirects or streams. A video player that seeks within the five minutes of the signed address does not come back to the service; after them, it asks the grant again and spends another use.

A Bunny Stream library needs the setting `cdn_hostname` for any read: without it, the read answers `422 library_setting_missing`.

## Revoke a grant

```bash
curl -H "$AUTH" -X DELETE $FM/v1/grants/b1411949-95d0-42b9-a668-f39d675b0a9e
```

The answer is `204`, and the address stops working at once. A signed address of the provider handed out before the revocation still works until its own expiry, at most `READ_URL_SECONDS` later.

## Read through the bus

A service that works through the bus can ask for a grant with the order `issue_read_grant` and receive it in `read_grant_issued`, with the address sealed for it. There, `rendition` may also be `audio`, which picks the lightest rendition with audio that can be read now. [Events and orders](page:guides/events-and-orders) shows the messages.

## When the grant answers an error

| Answer | `code` | Cause | What to do |
|---|---|---|---|
| `404` | `grant_not_found` | No grant has this token, or the file was deleted | Ask for a new grant |
| `410` | `grant_gone`, `reason: expired` | `expires_at` has passed | Ask for a new grant |
| `410` | `grant_gone`, `reason: revoked` | It was revoked | Ask for a new grant, if it should still be read |
| `410` | `grant_gone`, `reason: exhausted` | It was read `max_uses` times | Ask for a new grant with more uses, or none |
| `503` | `provider_unavailable` | The provider failed for a moment; no use was spent | Try again after `Retry-After` |
| `422` | `library_setting_missing` | A Bunny Stream library without `cdn_hostname` | Set `cdn_hostname` in its `bunny_stream` block, with `PATCH /v1/libraries/{provider}/{external_id}` |
| `502` | `provider_error` | The provider did not answer while signing or streaming | Try again |
| `429` | `rate_limited` | Too many requests from this address | Wait and try again |

Every use, refused or not, is written to the audit log with the `uuid` of the grant.
