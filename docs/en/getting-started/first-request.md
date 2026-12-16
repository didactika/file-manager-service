---
title: First request
summary: From nothing to a file stored and read back, with curl, on the local disk module of a Docker Compose installation.
order: 30
---

This page takes a running installation from nothing to a file stored and read back. It uses the local disk module, which needs no account at any provider, so every step works on the Docker Compose installation of [Installation](page:getting-started/installation). The same calls work with any other provider once its library is registered; [Register a library](page:guides/register-a-library) shows how.

Every example uses invented values. Set two variables in your shell first:

```bash
export FM=http://localhost:3000
export AUTH="authorization: Bearer fmk_admin.…"
```

## 1. Have a key

The key needs `libraries:admin` to register a library, `files:write` and `files:read` for the file and `grants:create` for the read grant. The key `admin` of the installation has them all, and its entry in the keys file has `"libraries": "*"`.

Check it:

```bash
curl -H "$AUTH" $FM/v1/providers
```

```json
{
  "data": [
    {
      "provider": "local",
      "title": "Local disk",
      "block": "local",
      "capabilities": ["attachments", "batch_delete", "listing"],
      "library": {
        "identifier": "directory",
        "schema": {
          "type": "object",
          "properties": {
            "directory": { "type": "string", "minLength": 1, "maxLength": 255, "pattern": "^[^\\s/\\\\]+$" },
            "prefix": { "type": "string", "maxLength": 255 }
          },
          "required": ["directory"],
          "additionalProperties": false
        }
      },
      "file": { "identifier": "path" },
      "credentials": []
    }
  ],
  "pagination": { "page": 1, "limit": 50, "total": 1, "totalPages": 1, "hasNext": false, "hasPrev": false },
  "_links": {
    "self": { "href": "http://localhost:3000/v1/providers?page=1&limit=50" },
    "first": { "href": "http://localhost:3000/v1/providers?page=1&limit=50" },
    "last": { "href": "http://localhost:3000/v1/providers?page=1&limit=50" }
  }
}
```

The answer is a page of every module turned on in `PROVIDERS`, in name order; the one above is shortened to the local module. Each module says the name of its block, the field that says where a library is at the provider (`directory` here) and the JSON Schema of that block: what a library of it is registered with in the next step. The local module has no credentials and no `direct_upload`: its content goes through the service.

## 2. Register a library

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/libraries/local -d '{
  "name": "Media",
  "local": { "directory": "media" }
}'
```

```json
{
  "provider": "local",
  "external_id": "media",
  "name": "Media",
  "local": { "directory": "media" },
  "capabilities": ["attachments", "batch_delete", "listing"],
  "credentials": { "fields": [] },
  "created_at": "2026-12-11T08:00:00.000Z",
  "updated_at": "2026-12-11T08:00:00.000Z"
}
```

The answer is `201 Created`. The provider goes in the address, and `local` is its block: `directory` is a directory `media` under `LOCAL_STORAGE_ROOT`, created at once. That directory is the `external_id` of the library, so from now on the library is `/v1/libraries/local/media` in every route, and that never changes. With events on, `file-manager.library_registered` is published.

## 3. Create a file

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/libraries/local/media/files -d '{
  "name": "lesson-01.mp4", "media_type": "video/mp4", "size_bytes": 734003200,
  "folder": "courses/2026", "metadata": { "unit": "01" }
}'
```

```json
{
  "file": {
    "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e",
    "library": { "provider": "local", "external_id": "media" },
    "folder": "courses/2026",
    "name": "lesson-01.mp4",
    "media_type": "video/mp4",
    "size_bytes": 734003200,
    "status": "pending_upload",
    "expires_at": "2026-12-13T08:58:00.000Z",
    "metadata": { "unit": "01" },
    "sha256": null,
    "local": { "path": "files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e/content" },
    "created_at": "2026-12-11T08:58:00.000Z",
    "updated_at": "2026-12-11T08:58:00.000Z"
  },
  "upload": {
    "protocol": "put",
    "url": "http://localhost:3000/v1/uploads/KzU8htGI_tTSL3YE1imnHNKgU9bHLbSBzjVEonoPPV4",
    "headers": { "content-type": "video/mp4" },
    "expires_at": "2026-12-11T09:58:00.000Z"
  }
}
```

| Field | Meaning |
|---|---|
| `file.uuid` | The identifier of the file in every other call |
| `file.status` | `pending_upload`: the record exists, the content has not arrived; it is waited for until `expires_at` |
| `upload` | The upload grant: send the content with one `PUT` to `url`, with the `headers` given, before `expires_at` (`UPLOAD_GRANT_SECONDS`, one hour by default) |

Because the local module cannot sign an address, `url` points to the service itself. With S3, Google Cloud Storage or Azure it would be a signed address of the store, and with Bunny Stream a TUS address; see [Upload a file](page:guides/upload-a-file). With events on, `file-manager.file_created` is published now.

## 4. Send the content

```bash
curl -X PUT -H "content-type: video/mp4" --upload-file lesson-01.mp4 \
  "http://localhost:3000/v1/uploads/KzU8htGI_tTSL3YE1imnHNKgU9bHLbSBzjVEonoPPV4"
```

```json
{ "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "status": "available" }
```

This call carries no `Authorization` header: the token in the address is the credential, and it works once. The service passes the content on to the disk as it arrives and never holds it whole. The file is now `available`, its size is the one found on the disk, and with events on `file-manager.file_available` is published.

## 5. Read the file

```bash
curl -H "$AUTH" "$FM/v1/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e?include=renditions"
```

```json
{
  "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e",
  "library": { "provider": "local", "external_id": "media" },
  "folder": "courses/2026",
  "name": "lesson-01.mp4",
  "media_type": "video/mp4",
  "size_bytes": 734003200,
  "status": "available",
  "metadata": { "unit": "01" },
  "sha256": null,
  "local": { "path": "files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e/content" },
  "created_at": "2026-12-11T08:58:00.000Z",
  "updated_at": "2026-12-11T08:58:04.000Z",
  "renditions": [
    { "key": "original", "kind": "original", "media_type": "video/mp4", "has_audio": true, "has_video": true, "size_bytes": 734003200 }
  ]
}
```

The local module offers one rendition, `original`.

## 6. Share it with a read grant

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST \
  $FM/v1/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e/grants -d '{ "expires_in_seconds": 3600, "max_uses": 3 }'
```

```json
{
  "uuid": "b1411949-95d0-42b9-a668-f39d675b0a9e",
  "file_uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e",
  "rendition": "original",
  "url": "http://localhost:3000/v1/content/l2ObDTyviJdVwMfE7qxNF0KI1PiZWx91X7ZySamEJu8",
  "expires_at": "2026-12-11T10:00:00.000Z",
  "max_uses": 3,
  "uses": 0
}
```

The `url` is shown only in this answer; the service keeps just the fingerprint of its token. Give it to whoever needs to read the file. It works without any credential, three times, for an hour:

```bash
curl -o copy.mp4 "http://localhost:3000/v1/content/l2ObDTyviJdVwMfE7qxNF0KI1PiZWx91X7ZySamEJu8"
```

The local module cannot sign an address, so the service streams the content itself, as `application/octet-stream`. With a provider that signs, the same address answers `302` and sends the reader to the provider; use `curl -L` to follow it. The fourth use answers `410` with the code `grant_gone` and `reason: exhausted`.

## What can go wrong

| Answer | Cause | What to do |
|---|---|---|
| `401 unauthorized` | The key is wrong, or the keys file was refused | Check the key, and that every entry of the keys file has `libraries` |
| `403 insufficient_scope` | The key lacks the scope of the route; `detail` names it | Use a key with that scope |
| `404 not_found` on the library | The library is not registered, or the key may not see it | Check the `provider` and the `external_id` of the library with `GET /v1/libraries`, and the `libraries` of the service key |
| `409 library_exists` | The library was already registered | Use it as it is |
| `422 provider_not_available` | The module is not in `PROVIDERS` | Turn it on and restart the API and the worker |
| `404 not_found` on the upload | The token was used already, or the upload grant expired | Create the file again |
| `422 upload_body_not_raw` | The content was sent as JSON | Send it raw, with its own media type |
| `409 file_not_available` on the grant | The content has not arrived yet | Send the content first |

[Errors](page:reference/errors) lists every code and [Troubleshooting](page:guides/troubleshooting) goes from symptoms to causes.

## Next

- [Upload a file](page:guides/upload-a-file) for every way to send content, with every provider.
- [Read a file](page:guides/read-a-file) for grants, renditions and revocation.
- [Manage attachments](page:guides/manage-attachments) to add captions and thumbnails.
- [Events and orders](page:guides/events-and-orders) to react to files through the bus.
