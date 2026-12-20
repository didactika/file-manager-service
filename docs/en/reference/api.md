---
title: API
summary: Every endpoint of the HTTP API v1, with its method, path, scope, what it does, its parameters and its answers, grouped by topic.
order: 20
---

This page lists every endpoint of the API. The [OpenAPI document](asset:api/openapi.yaml) is the contract, with every schema and an example of every answer.

## Conventions

| Topic | Rule |
|---|---|
| Address | Every route is under `PUBLIC_BASE_URL`, such as `https://files.example.org` |
| Credential | `Authorization: Bearer <service key or JWT>` on every route except the five marked "none" |
| Scope | Each route needs one scope; without it, `403 insufficient_scope` |
| Libraries | A library is written in paths with its provider and its `external_id`, what identifies it at the provider: `/v1/libraries/s3/media-example`, `/v1/libraries/bunny-stream/100001`. The `external_id` has no spaces or slashes; any other character an address does not take as it is goes percent-encoded. A library the credential may not see answers `404` |
| Provider blocks | What is of a provider goes in a block named after it and in its words (`s3`, `gcs`, `azure_blob`, `webdav`, `local`, `bunny_storage`, `bunny_stream`), in a library and in a file |
| Identifiers | Every identifier that is a uuid is called `uuid`; no internal database identifier is ever returned |
| Bodies | JSON (`application/json`), at most `BODY_LIMIT_BYTES` (`413 payload_too_large`); a body of another type answers `415 unsupported_media_type`, except on the three routes that read their body themselves (`PUT /v1/uploads/{token}`, the form of `.../files/upload` and the notices of a provider). A field not in the contract is refused with `400 invalid_request` |
| Text | Text the database cannot keep, a NUL character or broken UTF-16 (half of a surrogate pair), is refused with `400 invalid_request` wherever it is: in the address, the query or the body |
| Addresses the router refuses | A malformed address (bad percent-encoding) answers `400 invalid_request` and a segment longer than the router takes `414 uri_too_long`, both as problems; an `external_id` of 255 characters is reachable. A malformed `uuid` in an address answers `400` |
| Lists | HAL, as @didactika/prisma-autoread writes it: `{ "data": [...], "pagination": {...}, "_links": {...} }`. `pagination` has `page`, `limit`, `total`, `totalPages`, `hasNext`, `hasPrev` and, by cursor, `nextCursor`; `_links` has `self`, `first`, `last`, `prev` and `next` by page, or `self` and `next` by cursor, absolute and with the filters. Every list takes `page` (from 1) and `limit` (1 to 200, 50 by default), both in decimal digits (`0x10` or `1e1` answer `400`); the files of a library also take `cursor`, the `pagination.nextCursor` of the previous page, but not with `page`; a cursor the service did not write answers `400`. A list parameter may be repeated up to 200 times. A query parameter a route does not have answers `400 invalid_request` |
| Dates | ISO 8601 in UTC with milliseconds |
| Errors | `application/problem+json` with a stable `code`; see [Errors](page:reference/errors) |
| Limits | `RATE_LIMIT_PER_MINUTE` requests a minute per identity, once its credential is checked; failed authentications and the routes without a credential are counted per address, and an address past the limit of failures is refused before its credential is checked. Above it, `429 rate_limited` with `Retry-After`. The health routes are not counted |

## Endpoints

| Method and path | Scope | What it does |
|---|---|---|
| `GET /v1/providers` | `files:read` | The provider modules of the deployment |
| `GET /v1/providers/{provider}` | `files:read` | One module, with the schema of its block |
| `GET /v1/libraries` | `files:read` | The libraries the credential sees, of every provider |
| `GET /v1/libraries/{provider}` | `files:read` | The libraries of one provider the credential sees |
| `POST /v1/libraries/{provider}` | `libraries:admin` | Register a library of that provider |
| `GET /v1/libraries/{provider}/{external_id}` | `files:read` | Read a library |
| `PATCH /v1/libraries/{provider}/{external_id}` | `libraries:admin` | Change its name or the settings in its block |
| `DELETE /v1/libraries/{provider}/{external_id}` | `libraries:admin` | Remove it from the service |
| `PUT /v1/libraries/{provider}/{external_id}/credentials` | `libraries:admin` | Set or rotate its credentials |
| `POST /v1/libraries/{provider}/{external_id}/sync` | `libraries:admin` | Ask for a synchronisation |
| `GET /v1/providers/bunny-stream/video-libraries` | `libraries:admin` | The video libraries of the Bunny account |
| `POST /v1/providers/bunny-stream/video-libraries` | `libraries:admin` | Create a video library at Bunny and register it |
| `POST /v1/providers/bunny-stream/video-libraries/{id}/registration` | `libraries:admin` | Register a video library of the Bunny account |
| `PUT /v1/providers/bunny-stream/video-libraries/{id}/webhook` | `libraries:admin` | Have Bunny notify the service about a registered video library |
| `POST /v1/providers/bunny-storage/storage-zones` | `libraries:admin` | Create a storage zone at Bunny and register it |
| `POST /v1/libraries/{provider}/{external_id}/files` | `files:write` | Create a file and get its upload grant, or copy it from an address |
| `POST /v1/libraries/{provider}/{external_id}/files/upload` | `files:write` | Create a file and send its content in one form |
| `GET /v1/libraries/{provider}/{external_id}/files` | `files:read` | List its files |
| `GET /v1/files/{uuid}` | `files:read` | Read a file |
| `PATCH /v1/files/{uuid}` | `files:write` | Change a file |
| `DELETE /v1/files/{uuid}` | `files:delete` | Delete a file |
| `POST /v1/files/{uuid}/refresh` | `files:write` | Read its state again at the provider |
| `POST /v1/files/batch/get` | `files:read` | Read several files |
| `POST /v1/files/batch/update` | `files:write` | Change several files |
| `POST /v1/files/batch/delete` | `files:delete` | Delete several files |
| `PUT /v1/uploads/{token}` | None: the token | Send the content of a file through the service |
| `GET /v1/libraries/{provider}/{external_id}/folders` | `files:read` | List its folders |
| `POST /v1/libraries/{provider}/{external_id}/folders` | `files:write` | Create a folder |
| `DELETE /v1/libraries/{provider}/{external_id}/folders?path=…` | `files:delete` | Delete an empty folder |
| `GET /v1/files/{uuid}/attachments` | `files:read` | List the attachments of a file |
| `GET /v1/files/{uuid}/attachments/{kind}/{key}` | `files:read` | Read an attachment, sheet or content |
| `PUT /v1/files/{uuid}/attachments/{kind}/{key}` | `attachments:write` | Store an attachment, with a condition if wanted |
| `DELETE /v1/files/{uuid}/attachments/{kind}/{key}` | `attachments:write` | Remove an attachment |
| `POST /v1/files/{uuid}/attachments/batch` | `attachments:write` | Store several attachments of a file |
| `POST /v1/files/{uuid}/grants` | `grants:create` | Create a read grant |
| `GET /v1/grants/{uuid}` | `grants:create` | Read a read grant and its status |
| `DELETE /v1/grants/{uuid}` | `grants:create` | Revoke a read grant |
| `GET /v1/content/{token}` | None: the token | Read the content a grant gives access to, or one range of it |
| `HEAD /v1/content/{token}` | None: the token | Tell what a grant gives, without using it |
| `POST /v1/providers/{provider}/webhooks/{external_id}` | None: the signature | Receive a notice of a provider |
| `GET /v1/tasks/{uuid}` | `files:read` | Read a long task |
| `GET /v1/openapi.json`, `GET /v1/openapi.yaml` | `files:read` | The contract of this HTTP API (OpenAPI 3.1) |
| `GET /v1/asyncapi.json`, `GET /v1/asyncapi.yaml` | `files:read` | The contract of the messages of the service (AsyncAPI 3.0) |
| `GET /v1/operations/queue` | `operations:read` | The queue of jobs by type |
| `GET /v1/operations/metrics` | `operations:read` | Metrics of the last hour |
| `GET /health/live` | None | The process is up |
| `GET /health/ready` | None | The process can serve |

## Providers

### `GET /v1/providers`

A HAL page of the modules turned on in `PROVIDERS`, in name order. It takes `page` and `limit`.

| Field | Meaning |
|---|---|
| `provider`, `title` | The name of the module and a name for people |
| `block` | The name of its block in a library and in a file, such as `bunny_stream` |
| `capabilities` | What it can do |
| `library.identifier` | The field of the block that says where a library is at the provider, such as `bucket` or `library_id` |
| `library.schema` | The JSON Schema of the block of a library: the identifier and the settings, with their defaults |
| `file.identifier` | The field of the block of a file that says where it is, such as `key` or `video_id` |
| `credentials` | `[{ "name", "required" }]`: the credentials a library asks for |

See [Providers](page:reference/providers).

### `GET /v1/providers/{provider}`

`200` with one module, as in the list. `404` when it is unknown or not turned on.

## Libraries

### `GET /v1/libraries`

One page of the libraries the credential sees, of every provider, sorted by `provider` and, inside each, by `external_id`. It takes `page` and `limit`.

### `GET /v1/libraries/{provider}`

The same page with the libraries of one provider alone. `404` when the provider is not turned on and has no library.

### `POST /v1/libraries/{provider}`

`{provider}` is a module turned on. The body:

| Field | Required | Meaning |
|---|---|---|
| `name` | Yes | A name for people, at most 255 characters |
| The block of the provider, such as `s3` | Yes | Where the library is at the provider, under the name the module gives it (`bucket`, `container`, `library_id`…; without spaces or slashes, not `.` or `..`, at most 255 characters), which becomes its `external_id`, and the settings of the module, checked against its schema |

`201` with the library. `400 invalid_request` for any other field, `provider` and the block of another provider among them; `409 library_exists` if that place of the provider is registered; `422 provider_not_available` if the module is off; `404` if the credential may not see that library. A local library is checked at once. Publishes `library_registered`.

### The library

| Field | Meaning |
|---|---|
| `provider`, `external_id` | The module and what identifies the library at the provider: the two pieces of its address. They never change |
| `name` | As registered or changed |
| The block of the provider | Where the library is at the provider and its settings, with the defaults of the module filled in |
| `capabilities` | What its module can do |
| `credentials.fields` | One entry per credential set: `name`, `source` (`value` or `reference`), `set_at`, and `last4` for a value of at least 12 characters |
| `created_at`, `updated_at` | When it was registered and last changed |

### `GET /v1/libraries/{provider}/{external_id}`

`200` with the library, or `404`.

### `PATCH /v1/libraries/{provider}/{external_id}`

`name`, the block of the provider or both; the block replaces the settings whole and is checked. `200` with the library. `400` for an empty body or any other field, `provider` and `external_id` among them; `422 library_place_fixed` when the block names another place at the provider. A new name publishes `library_updated`.

### `DELETE /v1/libraries/{provider}/{external_id}`

`204`. Removes the library, its credentials and the records of its files, folders, attachments, uploads and grants from the service; the content at the provider stays. Publishes `library_removed`.

### `PUT /v1/libraries/{provider}/{external_id}/credentials`

Body `{ "credentials": { "<name>": "<value or secret:<name>>" } }`. Names must be those of the module; required ones never set before must be present. The library is opened at the provider with them before they are kept. `200` with `{ "fields": [...] }` as in the library. Errors: `400` for unknown or missing names, `422 secret_store_not_configured`, `secret_not_found`, `library_not_found_at_provider`, `credentials_invalid`, `502 provider_error`.

### `POST /v1/libraries/{provider}/{external_id}/sync`

`202` with a task of kind `library_sync`, or with the synchronisation already `queued` or `running`. `501` without `listing`. See [Synchronise a library](page:guides/synchronise-a-library).

## Bunny account

These routes need `BUNNY_ACCOUNT_KEY`; without it they answer `422 bunny_account_not_configured`. The account key only creates and finds; every library registered here works with its own key, as one registered with `POST /v1/libraries/{provider}`.

### `GET /v1/providers/bunny-stream/video-libraries`

`200` with a HAL page (`page`, `limit`) whose `data` is `[{ "id", "name", "library" }]`: the video libraries of the account, and in `library` the library of this service that holds it, as `{ "provider", "external_id" }`, or `null`.

### `POST /v1/providers/bunny-stream/video-libraries`

Body `{ "name", "bunny_stream"?, "webhook"? }`. Creates the video library at Bunny and registers it with its API key, as `/v1/libraries/bunny-stream/<its id at Bunny>`; `cdn_hostname` comes from its pull zone unless `bunny_stream` gives one. `201` with the library. Publishes `library_registered`. Errors: `422 bunny_name_rejected` when Bunny refuses the name.

### `POST /v1/providers/bunny-stream/video-libraries/{id}/registration`

Body `{ "bunny_stream"?, "webhook"? }`, or none. Registers a video library that already exists in the account, with its name and its API key, and, unless `webhook` is `false`, sets its webhook at Bunny to the address of this service. `201` with the library. Errors: `404` when the account has no such library, `409 library_exists` when it is already registered.

### `PUT /v1/providers/bunny-stream/video-libraries/{id}/webhook`

No body. For a video library registered without its webhook: keeps the read-only key of the library, which Bunny signs its notices with, and sets its webhook at Bunny to `/v1/providers/bunny-stream/webhooks/{id}` of this service. `200` with `{ "webhook_url", "library" }`. Errors: `404` when the library is not registered or the account does not have it, `422 bunny_webhook_unavailable` when Bunny gives no key to check the notices with.

### `POST /v1/providers/bunny-storage/storage-zones`

Body `{ "name", "region"?, "bunny_storage"? }`, `region` `DE` by default. Creates the storage zone at Bunny and registers it with its password and its storage endpoint, as `/v1/libraries/bunny-storage/<name>`. `201` with the library. Errors: `422 bunny_name_rejected` when the name is taken.

## Files

### `POST /v1/libraries/{provider}/{external_id}/files`

| Field | Required | Meaning |
|---|---|---|
| `name` | Yes | 1 to 1024 characters |
| `media_type` | Yes | A media type, such as `video/mp4` |
| `size_bytes` | No | A whole number, at least 0 |
| `folder` | No | A relative folder path, or `null` |
| `metadata` | No | At most 64 pairs and 4 KiB; `{}` by default |
| `source_url` | No | An address the provider copies the content from |

Any other field, `languages` among them, answers `400 invalid_request`. `201` with `{ "file": …, "upload": … }`. `upload` is the upload grant (`protocol`, `url`, `headers`, `expires_at`), or `null` with `source_url`. Errors: `422 upload_too_large`, `422 source_url_*` and `source_host_not_allowed`, `501 not_supported` for `source_url` without `copy_from_url`, `502 provider_error`. Publishes `file_created`. See [Upload a file](page:guides/upload-a-file).

### `POST /v1/libraries/{provider}/{external_id}/files/upload`

`multipart/form-data` with `name`, `media_type`, `folder` and `metadata` (a JSON object), all optional and in any order around `file`, the content; only `media_type` has to come before it. `name` and `media_type` default to those of the file sent. `201` with `{ "file": … }` once the content is at the provider (`available`, or `processing` while the provider prepares it). Errors: `400 invalid_request` (not a form, no `file`, a field after it, a wrong field), `413 payload_too_large` (over `PROXY_UPLOAD_MAX_BYTES`), `502 provider_error`; the file is deleted when the upload fails. Publishes `file_created`, and `file_available` when the content can be read. See [Upload a file](page:guides/upload-a-file).

### The file

| Field | Meaning |
|---|---|
| `uuid`, `library` | The file and its library (`provider`, `external_id`) |
| `folder`, `name`, `media_type` | Where it is, its name, its media type |
| `size_bytes` | When known |
| `metadata` | As set |
| `status` | `pending_upload`, `processing`, `available`, `failed` or `expired`; `failure_reason` while `failed`, `expires_at` while `pending_upload` |
| `sha256` | When the provider gives it |
| `media` | Only for audio or video, once the provider has told it: `duration_seconds` |
| The block of the provider, such as `bunny_stream` | Where the file is at the provider, under the name the module gives it (`key`, `object`, `blob`, `path`, `video_id`), and what the module shows, such as Bunny's `status`, `available_resolutions` and `mp4_fallback` |
| `created_at`, `updated_at` | |
| `renditions` | Only with `include=renditions`: `key`, `kind` (`original`, `video`, `audio`), `media_type`, `has_audio`, `has_video`, `size_bytes` |
| `attachments` | Only with `include=attachments`: the sheets of its attachments |

### `GET /v1/libraries/{provider}/{external_id}/files`

| Parameter | Meaning |
|---|---|
| `folder` | Only the files directly in this folder; a path as a folder is written (no empty, `.` or `..` part), or `400` |
| `status` | `pending_upload`, `processing`, `available`, `failed` or `expired` |
| `media_type` | A media type, or `type/*` for every subtype; anything else, such as `*/*`, answers `400` |
| `uuid` | One of these uuids: the parameter repeated or a list separated by commas, up to 200 |
| `q` | The name contains this text literally (`%` and `_` are not wildcards), whatever the case (a trigram index serves it), or the uuid or the id at the provider is this text. Where the trigram index could not be built, the name starts with this text |
| `updated_since` | Changed at or after this ISO 8601 time with a time zone |
| `include` | `renditions`, `attachments`, separated by commas |
| `page`, `limit`, `cursor` | Paging, by cursor unless `page` is given; not `page` with `cursor` |

`200` with a HAL page, newest first, read by cursor by default, so a long list costs the same at its end as at its start. Filters combine. Renditions come from what each file keeps, asked again of the provider only past `RENDITIONS_CACHE_SECONDS`.

### `GET /v1/files/{uuid}`

Takes `include`. `200` with the file. With `renditions`, the provider is asked when what the file keeps is older than `RENDITIONS_CACHE_SECONDS`. `410 file_deleted` while the mark of a deleted file lasts.

### `PATCH /v1/files/{uuid}`

At least one of `name`, `folder` (or `null`), `metadata` (replaced whole); any other field answers `400`. `200` with the file. Publishes `file_updated` with only what changed.

### `DELETE /v1/files/{uuid}`

`204`. Deletes the content and attachments at the provider, the record, its attachments, uploads and grants; leaves deletion marks, during which the file answers `410 file_deleted`. Publishes `file_deleted`, once: of two deletions of the same file that race, one answers `204` and the other `410`.

### `POST /v1/files/{uuid}/refresh`

One call to the provider. `200` with the file up to date; `404` when an available file is gone at the provider, which removes it. Publishes `file_available`, `file_updated` or `file_deleted` only on a change.

### `POST /v1/files/batch/get`

Body `{ "uuids": [...], "include": ["renditions", "attachments"] }`, 1 to 500 uuids. `200` with `items` and `not_found`.

### `POST /v1/files/batch/update`

Body `{ "items": [{ "uuid": "…", "changes": { "name", "folder", "metadata" } }] }`, 1 to 10,000 items. Up to 100: `200` with `results`, one `{ "uuid", "status" }` per item (`updated`, `not_found`). More: `202` with a task of kind `batch_update`.

### `POST /v1/files/batch/delete`

Body `{ "uuids": [...] }`, 1 to 10,000. Up to 100: `200` with `results` (`deleted`, `not_found`, or `rejected` with a `code`); a file another call deleted first, such as an overlapping batch, is `not_found`, so every file is deleted and published once. More: `202` with a task of kind `batch_delete`.

### `PUT /v1/uploads/{token}`

No credential: the token of the upload grant, used once. The body is the content, raw, with its media type. `200` with `{ "uuid", "status": "available" }`. Errors: `404` (unknown, used or expired token), `409 file_already_available`, `410 file_deleted` (the file was deleted while its content arrived, which is removed again from the provider), `413 payload_too_large` (over `PROXY_UPLOAD_MAX_BYTES`), `422 upload_body_not_raw` (sent as JSON), `502 provider_error`.

## Folders

### `GET /v1/libraries/{provider}/{external_id}/folders`

Every folder of the library, sorted by path, with `files`, the number of files directly in it, by HAL page (`page`, `limit`). `parent` keeps only the folders directly inside that path.

### `POST /v1/libraries/{provider}/{external_id}/folders`

Body `{ "path": "courses/2027" }`. `201` with `{ "path", "files" }`. An existing folder is not an error.

### `DELETE /v1/libraries/{provider}/{external_id}/folders?path=…`

`204`, with its subfolders. `409 folder_not_empty` when a file is in it or below; `404` when there is no such folder.

## Attachments

### `GET /v1/files/{uuid}/attachments`

The attachments of the file, sorted by kind and key, by HAL page (`page`, `limit`). `kind` keeps only the attachments of that kind.

### The attachment

`kind`, `key`, `label`, `language`, `origin` (`manual`, `generated`), `sha256`, `media_type`, `size_bytes`, `updated_at`.

### `GET /v1/files/{uuid}/attachments/{kind}/{key}`

With no `Accept`, or one that includes `application/json`: `200` with the sheet. With any other `Accept`: `200` with the content, in its media type, read from the provider. Both with `ETag`, the quoted `sha256`, when known; with `If-None-Match` naming it, `304` without a body. `404` when it does not exist; `400` for a kind or key that is not valid, the same for `PUT` and `DELETE`.

### `PUT /v1/files/{uuid}/attachments/{kind}/{key}`

Headers `If-None-Match` and `If-Match`, optional, as RFC 9110 evaluates them: `*`, or entity tags separated by commas (`If-Match` compares strongly, so a weak `W/` tag never matches; `If-None-Match` weakly). Body: `media_type` and `content` required; `label`, `language`, `origin` (`manual` by default), `encoding` (`utf-8` or `base64`). A `base64` content that is not base64, or text with a NUL character, answers `400`. `201` when created, `200` when replaced, with the sheet and `ETag`. Errors: `412 precondition_failed`, `422 attachment_too_large` (over 5 MiB decoded), `422 attachment_kind_not_supported` (Bunny Stream, other than `caption`), `502 provider_error`. Publishes `attachment_stored` when the content, origin or language changed.

### `DELETE /v1/files/{uuid}/attachments/{kind}/{key}`

Header `If-Match: "<sha256>"`, optional. `204`; `412 precondition_failed` when the fingerprint differs; `404` when it does not exist. Publishes `attachment_removed`.

### `POST /v1/files/{uuid}/attachments/batch`

Body `{ "items": [...] }`, 1 to 64 items, each the body of a `PUT` plus `kind`, `key`, and optionally `if_match` (the fingerprint, quoted or not) and `if_none_match: "*"`. `200` with `results`: `{ "kind", "key", "status": "stored", "sha256" }` or `{ …, "status": "precondition_failed" }`. The same kind and key twice answers `400`; an item too large or of a kind the provider does not keep fails the whole call.

## Grants

### `POST /v1/files/{uuid}/grants`

| Field | Default | Meaning |
|---|---|---|
| `rendition` | `original` | A rendition the file has |
| `expires_in_seconds` | `READ_GRANT_MAX_SECONDS` | At least 60; cut to `READ_GRANT_MAX_SECONDS` |
| `max_uses` | `null` | 1 to 1,000,000, or `null` for no limit |

`201` with `uuid`, `file_uuid`, `rendition`, `status`, `url` (shown only here), `expires_at` (by the database clock), `max_uses`, `uses`, `revoked_at`, `created_at`. Errors: `409 file_not_available`, `404` for a rendition the file does not have, `422 no_audio` when `audio` is asked for and no rendition has audio. A rendition is named by its key, such as `play_720p`, or by the keyword `audio`, the lightest rendition with audio that can be read now; the answer gives the key of the rendition read.

### `GET /v1/grants/{uuid}`

`200` with the grant and its `status` (`active`, `revoked`, `expired`, `exhausted`), computed by the database; never its address. `404 grant_not_found` when the grant does not exist or its file is not visible.

### `DELETE /v1/grants/{uuid}`

`204`; the address stops working at once, and a stream under it is cut at its next check. Revoking again keeps the first revocation. `404 grant_not_found` when the grant does not exist or its file is not visible.

### `GET /v1/content/{token}`

No credential: the token. With `HEAD`, the same checks and errors, but no use is counted, no address of the provider is asked for and no content is read: `200` with `Content-Type`, `Content-Length` for the original, and `Accept-Ranges: bytes` when the service streams. With `GET`, prepares the answer, then counts one use: `302` with `Location`, an address of the provider signed for `READ_URL_SECONDS` and never beyond the expiry of the grant, or `200` with the content streamed when the library cannot sign, cut when the client leaves and when the grant expires or is revoked. A stream serves one range of bytes of `Range` (`206` with `Content-Range`, one use) and answers `416 range_not_satisfiable` with `Content-Range: bytes */<size>`, and no use, to a range outside the content; several ranges or another unit are ignored and the whole content is sent. Errors: `404 grant_not_found`, `410 grant_gone` with `reason` (`expired`, `revoked`, `exhausted`, `file_unavailable`), `422 library_setting_missing`, `502 provider_error`, `503 provider_unavailable` with `Retry-After`; a failure of the provider spends no use.

## Provider notices

### `POST /v1/providers/{provider}/webhooks/{external_id}`

No credential: the signature. `{provider}` and `{external_id}` name the library, as in `/v1/libraries/{provider}/{external_id}`. The body is whatever the provider sends, checked byte for byte. `202` with `{ "accepted": true }` and a job queued; `401 invalid_signature`; `404` when the module has no such library; `501` for a module without `webhooks`. See [Receive provider notices](page:guides/receive-provider-notices).

## Tasks

### `GET /v1/tasks/{uuid}`

`200` with `uuid`, `kind` (`library_sync`, `batch_update`, `batch_delete`), `status` (`queued`, `running`, `completed`, `failed`), `progress` (`total`, `done`, `failed`), `result`, `created_at`, `finished_at`. Seen by the identity that started it or by one that sees every library; `404` otherwise.

## Contracts

The service serves its own contracts, so that a client, a gateway or a documentation portal reads them from the deployment it is going to call. They are the files kept in `docs/api` of the repository, in JSON or in YAML.

### `GET /v1/openapi.json` and `GET /v1/openapi.yaml`

`200` with the OpenAPI 3.1 document of this API. Its `servers` is the address of this deployment (`PUBLIC_BASE_URL`), so a tool that loads it calls the service it was read from.

### `GET /v1/asyncapi.json` and `GET /v1/asyncapi.yaml`

`200` with the AsyncAPI 3.0 document: the orders the service takes and the events it publishes.

The four routes ask for the scope `files:read`: whoever may read from the service may read its contracts. They answer `404` when the deployment does not carry the documents (`CONTRACTS_DIR`).

## Operations

### `GET /v1/operations/queue`

`200` with `types`: for each job type present, `pending`, `processing`, `retrying`, `failed` and `oldest_pending_seconds`. See [Operations](page:guides/operations).

### `GET /v1/operations/metrics`

`200` with `messaging`, `queue`, `provider_calls` and `grants` over the last hour. With `Accept: text/plain`, the Prometheus text format. See [Operations](page:guides/operations) for the names.

## Health

### `GET /health/live`

`200 { "status": "ok" }`.

### `GET /health/ready`

`200 { "status": "ok", "checks": { "database": "ok" } }`, or `503 { "status": "unavailable", "checks": { "database": "unavailable" } }`.
