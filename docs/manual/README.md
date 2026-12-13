# User manual

How to use file manager, step by step. Every example uses invented addresses and
identifiers; replace them with yours. The full contract, with every field and answer,
is in [`docs/api/openapi.yaml`](../api/openapi.yaml).

All the calls carry a credential:

```bash
export FM=https://files.example.org
export AUTH="authorization: Bearer fmk_ingest.…"
```

## 1. Register a library

A library is a container of files at a provider: a bucket, a container, a video library,
a folder of a disk. Register it once, with the settings of its provider module, then set
its credentials. `GET /v1/providers` tells which modules your deployment has and what
each one asks for.

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/libraries -d '{
  "provider": "s3", "external_id": "media-example",
  "name": "Course videos",
  "settings": { "region": "eu-west-1", "prefix": "videos" }
}'

curl -H "$AUTH" -H "content-type: application/json" -X PUT $FM/v1/libraries/s3:media-example/credentials -d '{
  "credentials": { "access_key_id": "AKIAEXAMPLE", "secret_access_key": "secret:s3-media-example" }
}'
```

A credential is either the value itself, kept encrypted, or `secret:<name>`, a file of
the secret directory mounted by the platform. The service checks that the credentials
open the library before keeping them, and never returns them: the answer only says
their names, where they come from, when they were set and the last four characters of
a long value.

The library is named `<provider>:<external_id>` everywhere else: `s3:media-example`.

## 2. Upload a file

Ask for the file first, with its name and media type. The answer is the file, still
`pending`, and an **upload grant**: where and how to send the content.

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/libraries/s3:media-example/files -d '{
  "name": "lesson-01.mp4", "media_type": "video/mp4", "size_bytes": 734003200,
  "folder": "courses/2026", "languages": ["es"], "metadata": { "unit": "01" }
}'
```

```json
{
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "status": "pending", "…": "…" },
  "upload": {
    "protocol": "put",
    "url": "https://media-example.s3.eu-west-1.amazonaws.com/videos/files/0d0f…/content?X-Amz-…",
    "headers": { "content-type": "video/mp4" },
    "expires_at": "2026-12-12T13:00:00.000Z"
  }
}
```

Send the content as the grant says, with its headers, before it expires:

| `protocol` | How |
|---|---|
| `put` | One `PUT` of the whole content to `url` |
| `tus` | A TUS upload to `url` with the headers given (Bunny Stream); any TUS client resumes it after a cut |

The content goes straight to the provider. For providers that cannot sign an upload
(local disk, WebDAV, Bunny Storage) the url is the service's own `PUT /v1/uploads/{token}`
and the content is passed on as it arrives, never stored.

When the content arrives the file becomes `available` and `file_available` is published.
The service learns it from the provider's signed notice when there is one, or checks by
itself with growing waits.

To copy a file that is already on the web, give `source_url` instead of uploading
(providers with `copy_from_url`, such as Bunny Stream).

## 3. Find and change files

```bash
curl -H "$AUTH" "$FM/v1/libraries/s3:media-example/files?folder=courses/2026&limit=50"
curl -H "$AUTH" "$FM/v1/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e?include=renditions,attachments"
curl -H "$AUTH" -H "content-type: application/json" -X PATCH $FM/v1/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e \
  -d '{ "languages": ["es", "en"] }'
```

Lists come newest first, in pages; pass `next_cursor` back as `cursor` for the next one.
Filter with `folder`, `status` (`pending` or `available`), `media_type` (`video/*` works),
`language` (the file has that tag), `q` (the name contains it, whatever the case) and
`updated_since`. The lists of libraries, folders (`parent`) and attachments (`kind`) are
short and come whole.
A change publishes `file_updated` with only what changed.

For many files at once use `POST /v1/files/batch/get`, `…/batch/update` and
`…/batch/delete`. Up to 100 are done inside the call; more become a **task** that you
follow with `GET /v1/tasks/{uuid}`.

**Languages** are BCP 47 tags, the main one first. **Metadata** are up to 64 key and
value pairs, 4 KiB in total.

## 4. Share a file: read grants

Another system that needs to read a file gets a read grant: an address of the service
that works without any credential, for a time and a number of uses you choose.

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/files/0d0f…/grants \
  -d '{ "rendition": "original", "expires_in_seconds": 3600, "max_uses": 3 }'
```

The answer has the `url` of the grant, shown only once: the service keeps just the
fingerprint of its token. Each use redirects to an address the provider signed for
`READ_URL_SECONDS`; ranges are asked of that address, so players can seek. A grant that
expired, was revoked (`DELETE /v1/grants/{uuid}`) or has no uses left answers `410`.

**Renditions** are the versions a provider offers: `original` always, and for Bunny
Stream the encoded MP4s (`play_720p`…). `include=renditions` lists them.

## 5. Attachments: captions, thumbnails

An attachment is a small file attached to another one, named by a kind and a key:
`caption/es`, `thumbnail/default`. Its content is kept at the provider.

```bash
curl -H "$AUTH" -H "content-type: application/json" -H "if-none-match: *" -X PUT \
  $FM/v1/files/0d0f…/attachments/caption/es -d '{
  "media_type": "text/vtt", "language": "es", "origin": "manual",
  "content": "WEBVTT\n\n00:00.000 --> 00:02.000\nHola\n"
}'
```

Writes can be conditional so that nobody overwrites by mistake: `If-None-Match: *` only
if it does not exist yet, `If-Match: "<etag>"` only if it has not changed since you read
it. `DELETE` takes `If-Match` too. A failed condition answers `412`. `origin` says whether a person (`manual`) or an
automatic process (`generated`) produced it; `language` is a BCP 47 tag, or `mul` when it
mixes several.

Read the sheet with `Accept: application/json` and the content with its own type
(`Accept: text/vtt`). `POST …/attachments/batch` stores several at once and reports each.

## 6. Files created elsewhere: synchronisation

What the service creates is recorded as it is created. When a library already had
content, or someone changes it directly at the provider, ask for a synchronisation:

```bash
curl -H "$AUTH" -X POST $FM/v1/libraries/s3:media-example/sync
```

It is a task. It adopts what the service did not know, brings known files in line,
removes what the provider no longer has, and publishes a fact only for real differences.
A file whose content is still arriving (`pending`) is never removed by it.
A file deleted through the service is never brought back. For a single file use
`POST /v1/files/{uuid}/refresh`.

## 7. Events

Subscribe a queue of yours to the exchange of the service (`events` by default) with the
routing keys you need, for example `file-manager.file_available`. Each message has `uuid`
and `fired_at`, then the objects of the fact. There is no agreed order: compare
`fired_at` and apply only what is newer. To read the content of a file named in an event,
ask for a read grant.

## 8. Operation

| Route | What |
|---|---|
| `GET /health/live` | The process is up |
| `GET /health/ready` | The process can serve (its database answers) |
| `GET /v1/operations/queue` | Background jobs by type and state, and how long the oldest waits |
| `GET /v1/operations/metrics` | The last hour: messages, queue, calls to each provider, grants. `Accept: text/plain` gives the Prometheus format |

A job that ends in FAILED publishes `notification_generated`. Retention removes old
records on its own (`RETENTION_*`). Every refusal of the API, every change and every use
of a grant is in `operations.audit_log`, without content or credentials.

## Errors

Every error is `application/problem+json` with a stable `code`:

| Status | Usual codes | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request does not match the contract; `detail` says what |
| 401 | `unauthorized`, `invalid_signature` | No valid credential, or a notice not signed by its provider |
| 403 | `insufficient_scope` | The credential lacks the scope of the route |
| 404 | `not_found` | It does not exist, or your credential may not see it |
| 409 | `library_exists`, `file_not_available`, `file_already_available`, `folder_not_empty` | The state does not allow it |
| 410 | `grant_expired`, `grant_revoked`, `grant_exhausted` | The read grant no longer works |
| 412 | `precondition_failed` | An `If-Match` or `If-None-Match` did not hold |
| 413 | `payload_too_large` | The content is larger than the deployment accepts |
| 422 | `provider_not_available`, `upload_too_large`, `source_host_not_allowed`… | Understood, but cannot be done as asked |
| 429 | `rate_limited` | Too many requests; try again later |
| 501 | `not_supported` | The provider of the library cannot do this |
| 502 | `provider_error` | The provider failed; the service already retried |
