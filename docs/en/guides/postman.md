---
title: Postman
summary: How to call the service from Postman with the collection of the repository, setting the address and the key as collection variables, what each folder and request does and answers, and what to change in the few requests that need it.
order: 100
---

Postman is a desktop and web application for sending HTTP requests by hand. The repository ships a ready *collection* for it, a saved group of requests, written from the OpenAPI document of the service. This guide imports it and walks through the main requests. A *collection variable* is a value every request of the collection can use, written `{{name}}`.

## What you need

| What | Where to get it |
|---|---|
| The collection | [Postman collection](asset:postman/file-manager-service.postman_collection.json), or `docs/_assets/postman/file-manager-service.postman_collection.json` in the repository |
| The address of the service | For a local installation, `http://localhost:3000` |
| A service key or a token | See [Authentication](page:guides/authentication). For every request of this guide it needs the seven scopes and `"libraries": "*"` |
| A file to upload | Any small file, such as a short video |

The collection is written by `tools/build-postman.mjs` from `docs/api/openapi.yaml`. It holds one folder per group of operations of the contract, one request per operation and per example body, and every example answer of the contract saved with its request.

## 1. Import the collection

1. In Postman choose **Import**.
2. Select the file `file-manager-service.postman_collection.json`.

Postman creates the collection "File manager API".

## 2. Set the address and the key

Open the collection and go to its **Variables** tab:

| Variable | Value | Meaning |
|---|---|---|
| `baseUrl` | `http://localhost:3000`, or the address of your deployment | Where the API answers. Every request starts with `{{baseUrl}}` |
| `key` | Your service key, `fmk_…`, or a token | Empty in the file. Keep its value out of shared workspaces |

The collection already uses **Bearer Token** authorization with `{{key}}` as the token, and every request inherits it. The health routes, the read of a grant and the upload through the service are marked to send no credential. The provider notice inherits the key, which the service ignores on that route: a notice is checked by its signature alone.

## 3. The folders and requests

| Folder | Requests | Scope |
|---|---|---|
| `providers` | The provider modules turned on and what each one takes (`GET /v1/providers`), and one module with the schema of its block (`GET /v1/providers/:provider`) | `files:read` |
| `libraries` | List, register, read, change and remove libraries; set or rotate credentials; ask for a synchronisation | `files:read`, `libraries:admin` |
| `bunny` | With `BUNNY_ACCOUNT_KEY`: list the video libraries of the Bunny account, create or register one, have Bunny notify the service about one, and create a storage zone (routes under `/v1/providers/bunny-stream` and `/v1/providers/bunny-storage`) | `libraries:admin` |
| `files` | Create a file (with an upload, or copied from an address), list, read, change (three example bodies), delete, refresh, the three batches, and send the content through the service (`PUT /v1/uploads/:token`) | `files:read`, `files:write`, `files:delete`; none for the upload |
| `folders` | List, create and delete folders | `files:read`, `files:write`, `files:delete` |
| `attachments` | List, read, store, remove, and store several at once | `files:read`, `attachments:write` |
| `grants` | Create a read grant, revoke it, and read the content it gives access to (`GET /v1/content/:token`) | `grants:create`; none for the read |
| `webhooks` | A notice of a provider about a library | None: it is checked by its signature |
| `tasks` | State of a long task | `files:read` |
| `contracts` | The OpenAPI and the AsyncAPI documents of the service, each in JSON and in YAML | `files:read` |
| `operations` | The queue, the metrics, and the two health routes | `operations:read`; none for health |

The path variables of each request, such as `provider`, `external_id`, `uuid` or `token`, are in its **Params** tab and hold the values of the examples of the contract, such as the library `bunny-stream` / `100001`. Replace them with yours before sending. To avoid copying values into every request, add collection variables such as `provider`, `external_id` and `file` and write `{{provider}}`, `{{external_id}}` and `{{file}}` as the values of the path variables.

The examples of answers of the contract are saved under each request, such as `201 directUpload` or `501 notSupported`: open them to see what an answer looks like before you send anything.

## 4. Check the connection

Send **The process can serve**. It needs no key:

```json
{ "status": "ok", "checks": { "database": "ok" } }
```

Then send **Provider modules turned on and what each one takes**. A `200` confirms that the key works. A `401` means the variable `key` is empty or wrong, or the keys file was refused.

## 5. Register a library and store a file

1. **Register a library**: set the path variable `provider` to a module of your deployment and replace the body with a library of it, for example, with `provider` set to `local`:

   ```json
   { "name": "Media", "local": { "directory": "media" } }
   ```

   The answer is `201`, with the `provider` and the `external_id` of the library. For a module with credentials, send **Set or rotate the credentials of a library** next, with the path variables `provider` and `external_id` set to them.

2. **Create a file and get its upload grant…**: set `provider` to `local` and `external_id` to `media`, and send a body such as:

   ```json
   { "name": "lesson-01.mp4", "media_type": "video/mp4", "folder": "courses/2026" }
   ```

   The answer is `201` with the file, `pending_upload`, and `upload`. Keep `file.uuid`.

3. Send the content:
   - with the local disk, WebDAV or Bunny Storage, open **Send the content of a file through the service**, set `token` to the last part of `upload.url`, choose **Body**, **binary**, select the file, and add the header `Content-Type` with its media type. The answer is `200` with `"status": "available"`;
   - with S3, Google Cloud Storage or Azure, create a new request `PUT` to `upload.url` itself, with the headers of `upload.headers`, the file as a **binary** body and **No Auth**;
   - with Bunny Stream, use a TUS client: Postman does not resume TUS uploads.

   Or skip steps 2 and 3 with **Create a file and send its content in one form**: set `provider` and `external_id`, choose the file in the `file` row of **Body**, **form-data**, keep `file` as the last row, and send. The answer is `201` with the file, with any module.

4. **Read a file** with `uuid` set to the file: `status` is `available` once the content arrived. Enable the query parameter `include` to see `renditions` and `attachments`.

## 6. Share and read it

1. **Create a read grant for a rendition of a file**: set `uuid` and send `{}` for the original, or a body with `rendition`, `expires_in_seconds` and `max_uses`. The example body asks for `play_360p`, a rendition of Bunny Stream: use a rendition your file has, as listed by **Read a file** with `include=renditions`, or the answer is `404`. The answer is `201` with `url`, shown only once.
2. **Read the content a grant gives access to**: set `token` to the last part of `url`. Postman follows the redirect of a provider that signs; with one that cannot, the answer is the content itself. Each send spends one use; after `max_uses` the answer is `410 grant_gone` with `reason: exhausted`.
3. **Revoke a read grant** with `uuid` set to the grant: `204`, and the read answers `410 grant_gone` with `reason: revoked`.

## 7. Query parameters

The query parameters of the list requests are all disabled, with example values. Tick only the ones you use and set their values: an example value left ticked filters by it, or starts the list at the wrong place.

| Request | Parameters |
|---|---|
| **List the files of a library** | `folder`, `status`, `media_type`, `q`, `updated_since`, `include`, `page`, `limit`, `cursor` (never `page` with `cursor`) |
| **List the libraries of every provider…** and **List the libraries of a provider…** | `page`, `limit` |
| **List the folders of a library** | `parent`: only the folders directly inside it; `page`, `limit` |
| **List the attachments of a file** | `kind`: only the attachments of that kind; `page`, `limit` |
| **Read a file** | `include` |

Every list answers HAL: `data`, `pagination` and `_links`. A parameter a request does not have answers `400`.

## 8. Look at the service

| Request | Shows |
|---|---|
| **Work waiting and in progress, by job type** | Jobs by type: pending, processing, retrying, failed, and how long the oldest pending one has waited |
| **Metrics of the service** | Messages, queue, calls to each provider and grants in the last hour. Add the header `Accept: text/plain` for the Prometheus format |
| **State of a long task** | A synchronisation or a large batch, with `uuid` set to the task |

## Import the OpenAPI document instead

The OpenAPI document can be imported directly: **Import**, then the file `docs/api/openapi.yaml` of the repository or the [OpenAPI document](asset:api/openapi.yaml), and choose to create a **Postman Collection**. Postman then writes its own collection; how it names and groups the requests and whether it creates the variables depends on its import settings. Create the variables `baseUrl` and `key`, set the authorization of the collection to **Bearer Token** with `{{key}}`, set the public routes to **No Auth**, and make sure every request starts with `{{baseUrl}}`. The collection of the repository already has all of this.

## When a request fails

| Answer | Cause | What to do |
|---|---|---|
| `401 unauthorized` | The `key` variable is empty or wrong, the request does not inherit the authorization, or the keys file was refused | Check the variable, the **Authorization** tab and the log of the API |
| `403 insufficient_scope` | The key lacks the scope; `detail` names it | Use a key with that scope |
| `400 invalid_request` | The body or a parameter does not match the contract; `detail` names the field | Correct it |
| `404 not_found` | A path variable still holds the value of the example, or the key may not see the library | Set your own values; check the `libraries` of the key |
| `422 upload_body_not_raw` | The upload was sent as JSON or form data | Send it as **binary** |
| No answer | `baseUrl` is wrong or the service is not running | Check `baseUrl` with the health request |
