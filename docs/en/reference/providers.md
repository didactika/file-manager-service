---
title: Providers
summary: One entry per provider module, with its capabilities, its block and what identifies a library and a file in it, its settings with defaults, its credentials, how uploads and reads travel, its limits and the variables that affect it.
order: 50
---

Each provider module of the service is listed here with everything a library of it needs. [Libraries and providers](page:concepts/libraries-and-providers) explains the model; [Register a library](page:guides/register-a-library) the calls. A module is available only when its name is in `PROVIDERS`.

Every module is subject to `PROVIDER_MAX_CONCURRENCY`, `PROVIDER_MAX_ATTEMPTS` and, for HTTP calls of the WebDAV and Bunny modules, `PROVIDER_TIMEOUT_MS`. What is of a provider travels in a block named after it and written in its words, in a library and in a file: where the library is, its settings, and where the file is. Settings are checked strictly: an unknown setting is refused. `GET /v1/providers/{provider}` gives the same as JSON, with the JSON Schema of the block. In the object stores, every key is written under `prefix`, when set, with the layout `files/<uuid>/content` and `files/<uuid>/attachments/<kind>/<key>`.

## Summary

| Module | Title | Library | Upload | Read | Renditions | Attachments | Notices | Copy from address |
|---|---|---|---|---|---|---|---|---|
| `local` | Local disk | Directory | Through the service | Through the service | Original | Yes | No | No |
| `s3` | S3 and compatible object stores | Bucket | Signed `PUT` | Signed `GET` | Original | Yes | No | No |
| `gcs` | Google Cloud Storage | Bucket | Signed `PUT` (V4) | Signed `GET` (V4) | Original | Yes | No | No |
| `azure-blob` | Azure Blob Storage | Container | SAS `PUT` | SAS `GET` | Original | Yes | No | No |
| `webdav` | WebDAV | Folder | Through the service | Through the service | Original | Yes | No | No |
| `bunny-storage` | Bunny Storage | Storage zone | Through the service | Signed pull zone, or through the service | Original | Yes | No | No |
| `bunny-stream` | Bunny Stream | Video library | TUS | Delivery network | Original and MP4 copies | Captions only | Yes | Yes |

## `local`

The disk of the service, one directory per library under `LOCAL_STORAGE_ROOT`.

| Item | Detail |
|---|---|
| Capabilities | `attachments`, `batch_delete`, `listing` |
| Block | `local`, in a library and in a file |
| `directory` | Where the library is: a plain directory name, a letter or digit, then letters, digits, `.`, `_` and `-`, without `..` |
| File | `path`: the path of the content inside the directory |
| Settings | `prefix` (text, at most 255 characters, optional) |
| Credentials | None |
| Check | The directory is created when the library is registered |
| Uploads | Through the service; written to a temporary file and renamed when complete |
| Reads | Streamed through the service, with a media type guessed from the key: `application/octet-stream` for the content of a file |
| Listing | Walks the directory; temporary files are left out |
| Deletion | `batch_delete` is declared; files are deleted one after another |
| Variables | `LOCAL_STORAGE_ROOT` (`./data`; `/data` in the Compose file and the Kubernetes base) |
| Limits | The API and the worker must share the directory. A key can never leave the directory of the library |

## `s3`

Amazon S3 and any store that speaks its API, such as MinIO, Cloudflare R2, Wasabi, Backblaze B2, DigitalOcean Spaces or SeaweedFS.

| Item | Detail |
|---|---|
| Capabilities | `direct_upload`, `signed_urls`, `attachments`, `batch_delete`, `listing` |
| Block | `s3`, in a library and in a file |
| `bucket` | Where the library is: the bucket |
| File | `key`: the key of the object |
| Settings | `region` (text, at most 64; `us-east-1`), `endpoint` (an `http` or `https` address of a store other than Amazon; optional), `force_path_style` (`true` writes the bucket in the path, as many compatible stores need; `false`), `prefix` (optional) |
| Credentials | `access_key_id`, `secret_access_key`; optional `session_token` |
| Check | A `HEAD` of the bucket |
| Uploads | A signed `PUT` with the header `content-type`, valid for the life of the upload grant, at least 60 seconds |
| Reads | A signed `GET`, valid for `READ_URL_SECONDS`, at least 30 seconds; only the rendition `original` |
| Listing | Pages of up to 1000 keys |
| Limits | One upload carries at most 5 GiB; a larger `size_bytes` answers `422 upload_too_large`. Deletions go 1000 keys per call |

## `gcs`

Google Cloud Storage, with its own API.

| Item | Detail |
|---|---|
| Capabilities | `direct_upload`, `signed_urls`, `attachments`, `batch_delete`, `listing` |
| Block | `gcs`, in a library and in a file |
| `bucket` | Where the library is: the bucket |
| File | `object`: the name of the object |
| Settings | `project_id` (text, at most 128; optional, the project of the key by default), `api_endpoint` (an address of another endpoint; optional), `emulator` (`true` only for a local emulator: no access token is asked of Google; `false`), `prefix` (optional) |
| Credentials | `service_account_json`: the whole JSON key of a service account, with `client_email` and `private_key` |
| Check | The bucket exists and the account can see it; otherwise `422 library_not_found_at_provider` |
| Uploads | A V4 signed `PUT` with `content-type`, valid until the upload grant expires |
| Reads | A V4 signed `GET`, valid for `READ_URL_SECONDS`; only `original` |
| Listing | Pages of up to 1000 objects |
| Deletion | `batch_delete` is declared; objects are deleted one after another |
| Limits | A key that is not a service account key answers `422 credentials_invalid` |

## `azure-blob`

Azure Blob Storage.

| Item | Detail |
|---|---|
| Capabilities | `direct_upload`, `signed_urls`, `attachments`, `batch_delete`, `listing` |
| Block | `azure_blob`, in a library and in a file |
| `container` | Where the library is: the container |
| File | `blob`: the name of the blob |
| Settings | `endpoint` (the address of the account, for an emulator or another cloud; by default the public address of the account in Azure), `prefix` (optional) |
| Credentials | `account_name`, `account_key` |
| Check | The container exists and the credentials can see it; otherwise `422 library_not_found_at_provider` |
| Uploads | A SAS address with create and write rights, with the headers `x-ms-blob-type: BlockBlob` and `content-type` |
| Reads | A SAS address with read rights, valid for `READ_URL_SECONDS`; only `original` |
| Listing | Pages of up to 5000 blobs |
| Deletion | `batch_delete` is declared; blobs are deleted one after another |
| Limits | One upload carries at most 5000 MiB; a larger `size_bytes` answers `422 upload_too_large` |

## `webdav`

Any WebDAV server, such as Nextcloud, ownCloud, Apache, nginx or rclone.

| Item | Detail |
|---|---|
| Capabilities | `attachments`, `listing` |
| Block | `webdav`, in a library and in a file |
| `base_path` | Where the library is: a folder under `base_url` |
| File | `path`: the path of the content inside the folder |
| Settings | `base_url` (an `http` or `https` address; required), `prefix` (optional) |
| Credentials | `username`, `password` (or an application password) |
| Check | The folder is created if missing and read with `PROPFIND` |
| Uploads | Through the service; missing folders are created |
| Reads | Streamed through the service |
| Listing | Walks the folders one by one |
| Limits | Requests ask for uncompressed answers, so sizes are the real ones |

## `bunny-storage`

Bunny Storage, a store of files.

| Item | Detail |
|---|---|
| Capabilities | `signed_urls`, `attachments`, `listing` |
| Block | `bunny_storage`, in a library and in a file |
| `storage_zone` | Where the library is: the storage zone |
| File | `path`: the path of the content inside the zone |
| Settings | `storage_endpoint` (the address of the storage API of the region of the zone; Bunny's main storage address by default), `pull_zone_url` (the address of the pull zone that serves the zone; optional), `prefix` (optional) |
| Credentials | `password` (the password of the zone); optional `token_key` (the token authentication key of the pull zone) |
| Check | A listing of the zone |
| Uploads | Through the service |
| Reads | With `pull_zone_url` and `token_key`: a redirect to the pull zone, signed with a SHA-256 token valid for `READ_URL_SECONDS`. Without either: streamed through the service |
| Listing | Walks the folders one by one |
| Other | The checksum the store gives becomes the `sha256` of the file |

## `bunny-stream`

Bunny Stream, a provider of videos.

| Item | Detail |
|---|---|
| Capabilities | `direct_upload`, `resumable_upload`, `signed_urls`, `renditions`, `attachments`, `webhooks`, `copy_from_url`, `listing` |
| Block | `bunny_stream`, in a library and in a file |
| `library_id` | Where the library is: the video library number, such as `100001` |
| File | `video_id`: the id Bunny gives the video |
| Settings | `api_url` (the address of the API; Bunny's by default), `tus_url` (the address of TUS uploads; Bunny's by default), `cdn_hostname` (the host of the delivery network of the library, such as `vz-example-100.b-cdn.example.org`; required to read), `cdn_scheme` (`https` or `http`; `https`), `collection_id` (a collection new videos are put in, at most 64; optional), `webhook_signature_header` (the header of the signature of notices; `x-bunnystream-signature`) |
| Credentials | `api_key` (the API key of the library); optional `token_key` (to sign addresses of the delivery network) and `webhook_secret` (to check notices) |
| Check | A listing of one video |
| Create | A video is created with the name of the file as its title, in `collection_id` when set. The `bunny_stream` block of the file shows its `video_id` and Bunny's `status`, `available_resolutions` and `mp4_fallback` |
| Uploads | TUS to `tus_url` with the headers `AuthorizationSignature` (SHA-256 of the library, the API key, the expiry and the video), `AuthorizationExpire`, `VideoId` and `LibraryId` |
| Copy | `source_url` asks Bunny to fetch the video |
| Available | When Bunny finishes encoding (status 4). Statuses 5 and 6, failed, make the check retry and end in `notification_generated` |
| Renditions | `original`, and `play_<resolution>` for each available resolution when the library keeps MP4 copies |
| Reads | A redirect to `<cdn_scheme>://<cdn_hostname>/<video>/original` or `/<video>/play_<resolution>.mp4`, signed with `token_key` for `READ_URL_SECONDS` when it is set, plain otherwise. Without `cdn_hostname`, `422 library_setting_missing` |
| Attachments | Only `caption`. The key is the language code at Bunny, the label its name. Content is read from the delivery network as `.vtt` |
| Notices | HMAC-SHA256 of the body with `webhook_secret`, in hexadecimal, in `webhook_signature_header`, optionally prefixed `sha256=`; the body names `VideoLibraryId` and `VideoGuid` |
| Listing | Pages of up to 1000 videos, ordered by date; captions are adopted |
| Limits | No folders at Bunny: the folder of a file lives only in the service. The media type of a video is `video/mp4` |

## Media types guessed from names

When a store does not give the media type of an object found by a synchronisation, it is guessed from the extension of its name:

| Extensions | Media type |
|---|---|
| `mp4`, `m4v`, `mov`, `webm`, `mkv`, `avi` | `video/mp4`, `video/x-m4v`, `video/quicktime`, `video/webm`, `video/x-matroska`, `video/x-msvideo` |
| `mp3`, `m4a`, `wav`, `ogg`, `flac` | `audio/mpeg`, `audio/mp4`, `audio/wav`, `audio/ogg`, `audio/flac` |
| `pdf`, `doc`, `docx`, `odt`, `rtf`, `txt` | `application/pdf`, `application/msword`, the Word and OpenDocument types, `application/rtf`, `text/plain` |
| `vtt`, `srt`, `json` | `text/vtt`, `application/x-subrip`, `application/json` |
| `png`, `jpg`, `jpeg`, `webp` | `image/png`, `image/jpeg`, `image/webp` |
| Anything else | `application/octet-stream` |
