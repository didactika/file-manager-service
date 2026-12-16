---
title: Organise files
summary: How to list and filter the files of a library, page through them, work with folders, rename and move files, set their metadata, change, read and delete many files at once, follow a batch as a task, refresh a file and delete it.
order: 50
---

This guide covers the everyday work on files that already exist: finding them, grouping them in folders, changing them and deleting them, one by one or by thousands. Reading needs `files:read`; changing, `files:write`; deleting, `files:delete`.

```bash
export FM=https://files.example.org
export AUTH="authorization: Bearer fmk_ingest.…"
```

## List the files of a library

```bash
curl -H "$AUTH" "$FM/v1/libraries/s3/media-example/files?folder=courses/2026&media_type=video/*&limit=50"
```

```json
{
  "data": [
    { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "name": "lesson-01.mp4", "folder": "courses/2026", "status": "available", "…": "…" }
  ],
  "pagination": { "page": 1, "limit": 50, "total": 1, "totalPages": 1, "hasNext": false, "hasPrev": false },
  "_links": {
    "self": { "href": "https://files.example.org/v1/libraries/s3/media-example/files?folder=courses%2F2026&media_type=video%2F*&page=1&limit=50" },
    "first": { "href": "https://files.example.org/v1/libraries/s3/media-example/files?folder=courses%2F2026&media_type=video%2F*&page=1&limit=50" },
    "last": { "href": "https://files.example.org/v1/libraries/s3/media-example/files?folder=courses%2F2026&media_type=video%2F*&page=1&limit=50" }
  }
}
```

| Parameter | Meaning |
|---|---|
| `folder` | Only the files directly in this folder |
| `status` | `pending_upload`, `processing`, `available`, `failed` or `expired` |
| `media_type` | Only this media type; `video/*` takes every subtype |
| `uuid` | Only these files; repeat it or separate the uuids with commas, up to 200 |
| `q` | Only the files whose name contains this text, whatever the case, or whose uuid or id at the provider (the video id in Bunny Stream) is this text |
| `updated_since` | Only the files changed at or after this ISO 8601 time, with its time zone |
| `include` | `renditions`, `attachments` or both, separated by commas |
| `page` | The page, from 1; 1 by default |
| `limit` | Files per page, 1 to 200; 50 by default |
| `cursor` | The `pagination.nextCursor` of the previous page, to read by cursor instead of by page |

Filters combine: a file must match every one given. A parameter the contract does not have answers `400 invalid_request`. Files come newest first. The answer is HAL, as @didactika/prisma-autoread writes it: `data`, `pagination` (`page`, `limit`, `total`, `totalPages`, `hasNext`, `hasPrev`) and `_links`. Follow `_links.next` until it is gone, or ask for any page with `page`; the links keep the filters. To read without skipping or repeating files while new ones arrive, send `cursor` instead of `page` (empty on the first call): the answer carries `pagination.nextCursor` and a `next` link until the last page. A cursor the service did not write, or `page` with `cursor`, answers `400`. With `include=renditions` the provider is asked once per file of the page, so keep pages small with it.

## Folders

A folder is a path inside a library, such as `courses/2026`. It exists when it was created or when a file is in it. Folders live in the service: at the provider nothing moves when a file changes folder.

```bash
curl -H "$AUTH" "$FM/v1/libraries/s3/media-example/folders"
```

```json
{
  "data": [{ "path": "courses/2026", "files": 42 }, { "path": "courses/2027", "files": 0 }],
  "pagination": { "page": 1, "limit": 50, "total": 2, "totalPages": 1, "hasNext": false, "hasPrev": false },
  "_links": {
    "self": { "href": "https://files.example.org/v1/libraries/s3/media-example/folders?page=1&limit=50" },
    "first": { "href": "https://files.example.org/v1/libraries/s3/media-example/folders?page=1&limit=50" },
    "last": { "href": "https://files.example.org/v1/libraries/s3/media-example/folders?page=1&limit=50" }
  }
}
```

`files` counts the files directly in the folder. Folders come sorted by path, in HAL pages like the files, asked with `page` and `limit` (50 by default, up to 200). With `parent=courses`, only the folders directly inside `courses` come, such as `courses/2026`, not `courses/2026/unit-01`. Any other parameter answers `400 invalid_request`.

| Task | Call | Answer |
|---|---|---|
| Create a folder | `POST …/folders` with `{ "path": "courses/2027" }` | `201` with the folder. Creating one that exists is not an error |
| Delete a folder | `DELETE …/folders?path=courses/2027` | `204`. Its subfolders go with it. A folder that still holds files, directly or below, answers `409 folder_not_empty`; one that does not exist, `404` |

A path is relative, with parts separated by `/`, without empty, `.` or `..` parts and without control characters; a final `/` is removed.

## Change a file

```bash
curl -H "$AUTH" -H "content-type: application/json" -X PATCH $FM/v1/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e -d '{
  "folder": "courses/2027", "name": "Lesson 01 (2027)", "metadata": { "unit": "01" }
}'
```

| Field | Effect |
|---|---|
| `name` | Renames the file in the service. At the provider, nothing changes |
| `folder` | Moves the file to another folder, created if new; `null` moves it to the root |
| `metadata` | Replaces the metadata whole: at most 64 pairs and 4 KiB |

At least one field is required, and any other field, `languages` among them, answers `400 invalid_request`: a file has no language of its own. The answer is the file after the change, and `file_updated` is published with only the fields that really changed. Sending the values the file already has changes nothing and publishes nothing.

Files cannot be copied, nor moved from one library to another: a library is a container at a provider. To have a file in another library, upload it there, or create it there with `source_url` when the module can copy.

## Many files at once

| Call | Body | Up to |
|---|---|---|
| `POST /v1/files/batch/get` | `{ "uuids": […], "include": ["attachments"] }` | 500 files |
| `POST /v1/files/batch/update` | `{ "items": [{ "uuid": "…", "changes": { … } }] }` | 10,000 files |
| `POST /v1/files/batch/delete` | `{ "uuids": […] }` | 10,000 files |

Reading answers `200` with `items`, the files found, and `not_found`, the `uuid`s that match nothing the credential may see.

Changing and deleting up to 100 files is done inside the call and answers `200` with one result per file:

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/files/batch/update -d '{
  "items": [
    { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "changes": { "folder": "courses/2027" } },
    { "uuid": "9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a", "changes": { "folder": "courses/2027" } }
  ]
}'
```

```json
{
  "results": [
    { "uuid": "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", "status": "updated" },
    { "uuid": "9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a", "status": "not_found" }
  ]
}
```

Each item of `batch/update` puts its changes inside `changes`, as above.

| `status` | Meaning |
|---|---|
| `updated` | Changed, or nothing to change |
| `deleted` | Deleted, at the provider too |
| `not_found` | No such file, or the credential may not see it |
| `rejected` | The provider failed to delete it; `code` says why, such as `provider_error`. The other files of the same library in that call are rejected with it |

Deletions are grouped by library, with one request to the module per library: the S3 module deletes up to 1000 keys per call to the store, and the other modules delete one object or video after another.

More than 100 files become a *task*: the answer is `202` with the task, which the worker runs in chunks of 100 with the libraries of the credential that asked.

```json
{
  "uuid": "84655405-73b4-40cc-8774-c8105ffd94ce",
  "kind": "batch_update",
  "status": "queued",
  "progress": { "total": 4200, "done": 0, "failed": 0 },
  "result": null,
  "created_at": "2026-12-11T08:30:00.000Z",
  "finished_at": null
}
```

Follow it with `GET /v1/tasks/{uuid}` until `status` is `completed` or `failed`. `done` counts the files changed or deleted, `failed` the others, and `result` gives the count of each outcome at the end:

```bash
curl -H "$AUTH" $FM/v1/tasks/84655405-73b4-40cc-8774-c8105ffd94ce
```

## Refresh a file

```bash
curl -H "$AUTH" -X POST $FM/v1/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e/refresh
```

One call to the provider reads the state of the file and brings the record up to date, without waiting for a notice or a check. `file_available`, `file_updated` or `file_deleted` is published only when something changed. It needs `files:write`. An `available` file the provider no longer has is removed, and the answer is `404`.

## Delete a file

```bash
curl -H "$AUTH" -X DELETE $FM/v1/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e
```

The answer is `204`. The content and every attachment are deleted at the provider, then the record with its read grants, and `file_deleted` is published. A mark keeps a late notice or a synchronisation from bringing the file back for `RETENTION_DELETED_RECORD_DAYS`. If the provider fails, the answer is `502 provider_error` and the file stays as it was.

## What can go wrong

| Answer | Cause | What to do |
|---|---|---|
| `400 invalid_request` | A parameter or field the contract does not allow, a cursor that is not the service's, an empty change | `detail` names the problem |
| `404 not_found` | The file or library does not exist, or the credential may not see it | Check the `uuid` and the libraries of the credential |
| `409 folder_not_empty` | The folder still holds files | Move or delete them first |
| `502 provider_error` | The provider failed during a refresh or a deletion | Try again |
