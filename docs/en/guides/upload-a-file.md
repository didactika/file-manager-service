---
title: Upload a file
summary: How to create a file and send its content, in one form request or in two steps (straight to the provider with a signed grant, through the service, or copied by the provider from an address), and how to know when it is available.
order: 30
---

The simplest way is one form request with the file in it. Otherwise uploading a file takes two steps: ask the service for the file, then send the content as the answer says. Which way the content travels depends on the module of the library, and the answer of the first step tells it. The calls need `files:write`.

```bash
export FM=https://files.example.org
export AUTH="authorization: Bearer fmk_ingest.…"
```

## In one request

`POST /v1/libraries/{provider}/{external_id}/files/upload` creates the file and takes its content in the same `multipart/form-data` request, with any module: the content goes through the service, which passes it on as it arrives and never stores it. It is the simplest way when the client is a form, Postman or a script that does not speak TUS.

```bash
curl -H "$AUTH" -X POST $FM/v1/libraries/bunny-stream/100001/files/upload \
  -F name="Lesson 01" -F folder=courses/2026 -F 'metadata={"unit":"01"}' \
  -F file=@lesson-01.mp4
```

| Field | Required | Meaning |
|---|---|---|
| `file` | Yes | The content. It must be the **last** field of the form |
| `name` | No | The name of the file; the name of the file sent when absent |
| `media_type` | No | Its media type; the one the client declared for `file` when absent |
| `folder` | No | A folder path such as `courses/2026` |
| `metadata` | No | A JSON object of up to 64 pairs of text, 4 KiB in total |

The answer is `201` with `{ "file": … }` once the content is at the provider: `available`, or `processing` while the provider still prepares it, as Bunny Stream does while it encodes (see step 3). Nothing has to be computed beforehand, not even the size.

| Rule | Answer when broken |
|---|---|
| The body is `multipart/form-data` with one file in the field `file` | `400 invalid_request` |
| The fields go in any order, before or after `file`. Only `media_type`, when sent, comes before `file`: it says how the content that follows is stored | `400 invalid_request`, and the file is deleted |
| The fields follow the same rules as in step 1 | `400 invalid_request` |
| The content is at most `PROXY_UPLOAD_MAX_BYTES` (5 GiB) | `413 payload_too_large`, and the file is deleted |

The other ways below send the content straight to the provider and resume a cut upload; this one does not, so for very large files over unreliable networks prefer TUS or a signed `PUT`.

## 1. Ask for the file

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/libraries/s3/media-example/files -d '{
  "name": "lesson-01.mp4", "media_type": "video/mp4", "size_bytes": 734003200,
  "folder": "courses/2026", "metadata": { "unit": "01" }
}'
```

| Field | Required | Meaning |
|---|---|---|
| `name` | Yes | The name of the file, at most 1024 characters |
| `media_type` | Yes | Its media type, such as `video/mp4` or `application/pdf`. Signed uploads require the same `content-type` |
| `size_bytes` | No | Its size, when known. It lets the service refuse at once what is too large |
| `folder` | No | A folder path such as `courses/2026`; created if it is new |
| `metadata` | No | Up to 64 pairs of text, 4 KiB in total |
| `source_url` | No | Copy the content from this address instead of uploading it (fourth way below) |

The answer is `201` with the file, `pending_upload`, and the upload grant in `upload`. `file_created` is published.

```json
{
  "file": { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "status": "pending_upload", "expires_at": "2026-12-13T08:58:00.000Z", "…": "…" },
  "upload": {
    "protocol": "put",
    "url": "https://media-example.s3.example.org/videos/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e/content?X-Amz-…",
    "headers": { "content-type": "video/mp4" },
    "expires_at": "2026-12-11T09:58:00.000Z"
  }
}
```

Keep `file.uuid`. Send the content before `upload.expires_at` (`UPLOAD_GRANT_SECONDS`, one hour by default), with every header of `upload.headers`. If the grant expires, create the file again and delete the one left `pending_upload` (it expires on its own after `UPLOAD_VERIFICATION_MAX_HOURS`).

## 2. Send the content

### Straight to an object store

S3, Google Cloud Storage and Azure answer with `protocol: put` and a signed address of the store. Send the whole content with one `PUT`:

```bash
curl -X PUT -H "content-type: video/mp4" --upload-file lesson-01.mp4 \
  "https://media-example.s3.example.org/videos/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e/content?X-Amz-…"
```

| Module | Headers in the grant | Largest content |
|---|---|---|
| `s3` | `content-type` | 5 GiB; a larger `size_bytes` answers `422 upload_too_large` |
| `gcs` | `content-type` | As the store allows |
| `azure-blob` | `x-ms-blob-type: BlockBlob`, `content-type` | 5000 MiB; a larger `size_bytes` answers `422 upload_too_large` |

The store answers the `PUT` itself; the service is not involved. It learns that the content arrived from its own check, every `UPLOAD_VERIFICATION_INTERVAL_MS` (5 seconds) for the first two minutes, then every 15 seconds until a quarter of an hour, every minute until an hour and every five minutes after that.

### Straight to Bunny Stream with TUS

Bunny Stream answers with `protocol: tus`. TUS is an open protocol for uploads that can be resumed after a cut; use any TUS client:

```json
{
  "protocol": "tus",
  "url": "<the TUS address of the library>",
  "headers": {
    "AuthorizationSignature": "<computed by the service>",
    "AuthorizationExpire": "1797073200",
    "VideoId": "e0297f5d-82c3-480c-93fd-2ef0e290799b",
    "LibraryId": "100001"
  },
  "expires_at": "2026-12-11T14:58:00.000Z"
}
```

Give the client `url` as its endpoint and every header of `headers`. The signature allows the upload of that one video until `AuthorizationExpire`, a time in seconds since 1970; the API key of the library never reaches the client. If the connection is cut, the client resumes where it stopped.

Bunny then encodes the video. The file becomes `available` when the encoding finishes, which takes longer than the upload. The service learns it from Bunny's notice, when the library has a `webhook_secret` and Bunny sends notices to the service (see [Receive provider notices](page:guides/receive-provider-notices)), or from its own check.

### Through the service

The local disk, WebDAV and Bunny Storage cannot sign an upload. They answer with `protocol: put` and an address of the service:

```json
{
  "protocol": "put",
  "url": "https://files.example.org/v1/uploads/KzU8htGI_tTSL3YE1imnHNKgU9bHLbSBzjVEonoPPV4",
  "headers": { "content-type": "video/mp4" },
  "expires_at": "2026-12-11T09:58:00.000Z"
}
```

Send the content raw, with its own media type, in one `PUT` and without `Authorization`:

```bash
curl -X PUT -H "content-type: video/mp4" --upload-file lesson-01.mp4 \
  "https://files.example.org/v1/uploads/KzU8htGI_tTSL3YE1imnHNKgU9bHLbSBzjVEonoPPV4"
```

```json
{ "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "status": "available" }
```

The token in the address is the credential and works once. The service passes the content on to the provider as it arrives and never stores it or holds it whole: a study measured 61 MiB more memory in the process while streaming 1 GiB (see [Performance](page:studies/performance)). When the upload ends, the service reads the state of the file at the provider and the file is `available` in the same answer.

| Rule | Answer when broken |
|---|---|
| The content is at most `PROXY_UPLOAD_MAX_BYTES` (5 GiB), checked on `content-length` and while it streams. With `size_bytes` above it, the file is refused at creation | `413 payload_too_large`, or `422 upload_too_large` at creation |
| The body is raw, not JSON (`content-type: application/json` is read as JSON) | `422 upload_body_not_raw` |
| The token is unknown, already used or expired | `404 not_found` |
| The content of the file already arrived | `409 file_already_available` |

If the upload is cut before it ends, the file stays `pending_upload` and the same address works again until it expires; while one request sends the content, another gets `409 upload_in_progress`; send the whole content again. The local module writes to a temporary file and keeps nothing of a cut upload.

### Copied by the provider from an address

When the content is already on the web, give `source_url` instead of uploading:

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/libraries/bunny-stream/100001/files -d '{
  "name": "Lesson 02", "media_type": "video/mp4", "folder": "courses/2026",
  "source_url": "https://archive.example.org/media/lesson-02.mp4"
}'
```

The answer has the file, `pending_upload`, and `upload: null`: the provider fetches the content itself. Only modules with `copy_from_url` can do it, which in this version is Bunny Stream; the others answer `501 not_supported`.

The address is checked before anything is asked of the provider:

| Rule | `code` when broken (`422`) |
|---|---|
| It is a valid address without a user or password | `source_url_invalid` |
| It uses HTTPS | `source_url_not_https` |
| Its host resolves | `source_url_unresolvable` |
| It resolves only to public addresses, and its host is one of `SOURCE_URL_ALLOWED_HOSTS` when that list is set | `source_host_not_allowed` |

## 3. Know when it is available

| Way | How |
|---|---|
| Events | Listen to `file-manager.file_available`; its `file.uuid` is the one you kept. See [Events and orders](page:guides/events-and-orders) |
| Polling | `GET /v1/files/{uuid}` until `status` is `available` |
| Ask the provider now | `POST /v1/files/{uuid}/refresh` reads the state at the provider in one call and answers the file up to date |

The check of the service gives up after `UPLOAD_VERIFICATION_MAX_HOURS` (48 hours): a file whose content never arrived becomes `expired`, what the provider reserved is removed and `file_expired` is published. A video Bunny fails to encode becomes `failed` and `file_failed` is published; encoded again at Bunny, it becomes `available`.

## What can go wrong

| Answer | Cause | What to do |
|---|---|---|
| `400 invalid_request` | A field does not follow the contract: a media type, a folder with `..`, too much metadata, or a field the body does not have, such as `languages` | `detail` names the field |
| `404 not_found` | The library is not registered, or the credential may not see it | Check the provider and the `external_id` in the address, and the libraries of the credential |
| `422 upload_too_large` | `size_bytes` is over the limit of the provider or of `PROXY_UPLOAD_MAX_BYTES` | Split the content, or raise the limit for uploads through the service |
| `422 provider_not_available` | The module of the library is not turned on | Turn it on in `PROVIDERS` |
| `501 not_supported` | `source_url` with a module that cannot copy | Upload the content instead |
| `502 provider_error` | The provider did not reserve the file or sign the grant | Check the credentials of the library; try again |
| The signed `PUT` answers `403` at the store | The grant expired, or the `content-type` differs from the one of the grant | Send the headers of the grant, before it expires |
| The file stays `pending_upload` or `processing` | The content did not reach the provider, or Bunny is still encoding | Check the upload; `POST …/refresh`; look for `notification_generated` |
