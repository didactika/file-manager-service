---
title: Files and their life
summary: What a file record holds, the three ways its content arrives, how the service learns that it arrived, its states, how it is changed, replaced and deleted, what brings it back or not, and what each event says.
order: 30
---

A *file* is the record the service keeps of one piece of content at a provider: a video, an audio or a document. This page covers everything that happens to that record. The content itself is always at the provider.

## What a file holds

| Field | Meaning |
|---|---|
| `uuid` | The identifier of the file, given by the service |
| `library` | The library, as its `provider` and its `external_id` |
| `folder` | Its folder inside the library, such as `courses/2026`, or `null` |
| `name` | Its name for people, at most 1024 characters |
| `media_type` | The media type of the content, such as `video/mp4` |
| `size_bytes` | The size, as given when it was created and then as the provider tells it; `null` while unknown |
| `status` | `pending` or `available` |
| `metadata` | Up to 64 pairs of a key and a text value, 4 KiB in total. Keys use letters, digits, `_`, `.`, `:` and `-`, up to 128 characters; values up to 1024 |
| `sha256` | The fingerprint of the content, when the provider gives one (Bunny Storage); `null` otherwise |
| `media` | Only for audio and video, once the provider has told something of it: `duration_seconds` (Bunny Stream). Absent otherwise |
| The block of the provider | What is the provider's own, under the name of the provider: where the file is there (`bunny_stream.video_id`, `s3.key`, `gcs.object`, `azure_blob.blob`, `path` for the others) and whatever else the module shows, such as Bunny's status and resolutions. A client may ignore it |
| `created_at`, `updated_at` | When it was created and last changed |
| `renditions` | Only with `include=renditions`: the versions the provider offers, read from the provider at that moment |
| `attachments` | Only with `include=attachments`: the sheets of its attachments |

No internal database identifier is ever returned; every identifier that is a uuid is called `uuid`.

A file has no language of its own: what a video or a document is in is the business of whoever uses it, and goes in `metadata` if it must be kept. `languages` is refused in a new file and in a change. An attachment does have a `language`, which is how a provider tells one caption track from another.

## Three ways for the content to arrive

| Way | When | The client |
|---|---|---|
| Direct upload | The module has `direct_upload`: S3, Google Cloud Storage, Azure, Bunny Stream | Sends the content to the provider with the upload grant: one `PUT` to a signed address, or a TUS upload to Bunny Stream |
| Upload through the service | The module has no `direct_upload`: local disk, WebDAV, Bunny Storage | Sends the content raw to `PUT /v1/uploads/{token}` of the service, which passes it on to the provider as it arrives |
| Copy from an address | `source_url` is given and the module has `copy_from_url`: Bunny Stream | Sends nothing: the provider fetches the content from that HTTPS address |

The upload grant says which one applies (`protocol` `put` or `tus`) and holds the address, the headers to send and the expiry, `UPLOAD_GRANT_SECONDS` after creation (one hour by default, from one minute to seven days). The token of an upload through the service works once, and is kept only as a fingerprint.

An address to copy from must be HTTPS, carry no user or password, resolve to public addresses only and, when `SOURCE_URL_ALLOWED_HOSTS` is set, have one of its hosts. `ALLOW_PRIVATE_NETWORKS=true` lifts the checks on HTTPS and on private addresses; it is meant for tests.

[Upload a file](page:guides/upload-a-file) gives the steps for each way.

## How the service learns that the content arrived

| Path | Used for |
|---|---|
| The end of the upload through the service | Local disk, WebDAV, Bunny Storage: the `api` reads the state at once and the answer of the upload already says `available` |
| A signed notice of the provider | Bunny Stream, when the library has a `webhook_secret` and Bunny is told to send notices to the service |
| The check of the `worker` | Every file: an `UPLOAD_VERIFICATION` job, every `UPLOAD_VERIFICATION_INTERVAL_MS` (5 seconds) for the first two minutes, then every 15 seconds until a quarter of an hour, every minute until an hour and every five minutes after that, for up to `UPLOAD_VERIFICATION_MAX_HOURS` |
| `POST /v1/files/{uuid}/refresh` | Any file, when asked: one call to the provider |

Whichever path it is, the service reads the state from the provider and applies it. When the content is there and complete, the file becomes `available` and `file_available` is published. When the provider says the size or the duration changed, they are saved; `file_updated` is published only for a file that was already available.

## States

```text
              POST …/files
                   │
                   ▼
              ┌─────────┐  content at the provider   ┌───────────┐
              │ pending │ ─────────────────────────► │ available │
              └─────────┘                            └───────────┘
                   │                                       │
                   └──────── DELETE, or gone at ───────────┘
                             the provider (available only)
                                     │
                                     ▼
                         record removed, mark left
```

| State | Meaning | Read grants |
|---|---|---|
| `pending` | The content has not arrived, or the provider has not finished processing it | Refused: `409 file_not_available` |
| `available` | The content is at the provider and can be read | Allowed |

A `pending` file is never taken for deleted because the provider does not have its content yet: that is the normal state before the upload. An `available` file that the provider no longer has is removed when the service finds out, with `file_deleted`.

## Changing a file

`PATCH /v1/files/{uuid}` changes `name`, `folder` and `metadata`. `metadata` is replaced whole, not merged. Moving a file to another folder is changing its `folder`; `null` moves it to the root of the library. The folder is created in the service when it is new; at the provider nothing moves, because the folder of a file lives only in the service. `file_updated` is published with only the fields that really changed, each with its whole new value.

Batches change or delete up to 10,000 files in one call; up to 100 are done inside the call and more become a task. [Organise files](page:guides/organise-files) shows them.

## Replacing the content

There is no route to replace the content of a file. To store a new version, create a new file and delete the old one when the new one is `available`. Attachments, on the other hand, are replaced in place; see [Attachments](page:concepts/attachments).

## Deleting a file

`DELETE /v1/files/{uuid}` deletes the content and every attachment at the provider (the whole video at Bunny Stream), then removes the record, its attachments, uploads and read grants, and publishes `file_deleted`. Its read grants stop working at once.

The service leaves a *deletion mark*: the library and the provider reference of the file. While the mark exists, a late notice of the provider is ignored and a synchronisation does not adopt the file again. Marks are kept `RETENTION_DELETED_RECORD_DAYS` (30 days by default) and then swept by the date of the deletion. Creating a new file with the same provider reference removes the mark.

A file also disappears without a call when its provider no longer has it: a refresh, a notice or a synchronisation that finds an `available` file missing removes it in the same way. A synchronisation removes, at its end, every `available` file created before it started that the provider did not list, and keeps the `pending` ones; see [Synchronise a library](page:guides/synchronise-a-library).

## What each event says

| Event | Published when | It carries |
|---|---|---|
| `file_imported` | A synchronisation finds a file that was already at the provider | The sheet with its `status`, and the renditions and attachments when it is `available` |
| `file_created` | A file is created through the API | The sheet of the file: `uuid`, `library`, `folder`, `name`, `media_type`, `size_bytes`, `metadata`, and `media` once the provider has told it |
| `file_available` | The content is at the provider and can be read | The sheet, up to 16 renditions (`key`, `kind`, `has_audio`, `has_video`, `size_bytes`) and the attachments (`kind`, `key`, `language`, `origin`) |
| `file_updated` | A change through the API, or a new size or duration from the provider for an available file | The `uuid` and `library` of the file and `changes`: only what changed, with its new value |
| `file_deleted` | The file was deleted, through the API, a batch or because the provider no longer has it | The `uuid` and `library` of the file |

No event carries the content, a credential or an address of the provider. To read the content, a consumer asks for a read grant. Events have no agreed order: compare `fired_at` and apply only what is newer. [Events](page:reference/events) has an example of each.
