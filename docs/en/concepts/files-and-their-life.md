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
| `status` | `pending_upload`, `processing`, `available`, `failed` or `expired`; see [States](#states) |
| `failure_reason` | Only while `failed`: `provider_processing_failed` or `upload_rejected` |
| `expires_at` | Only while `pending_upload`: until when the content is waited for |
| `metadata` | Up to 64 pairs of a key and a text value, 4 KiB in total. Keys use letters, digits, `_`, `.`, `:` and `-`, up to 128 characters; values up to 1024 |
| `sha256` | The fingerprint of the content, when the provider gives one (Bunny Storage); `null` otherwise |
| `media` | Only for audio and video, once the provider has told something of it: `duration_seconds` (Bunny Stream). Absent otherwise |
| The block of the provider | What is the provider's own, under the name of the provider: where the file is there (`bunny_stream.video_id`, `s3.key`, `gcs.object`, `azure_blob.blob`, `path` for the others) and whatever else the module shows, such as Bunny's status and resolutions. A client may ignore it |
| `created_at`, `updated_at` | When it was created and last changed |
| `renditions` | Only with `include=renditions`, and only for an `available` file: the versions the provider offers, as it last told them; they are asked again after `RENDITIONS_CACHE_SECONDS` |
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

Whichever path it is, the service reads the state from the provider and applies it. When the content arrived and the provider still prepares it (Bunny Stream encoding), the file becomes `processing`. When it is complete, the file becomes `available` and `file_available` is published, with the renditions read before anything is written: if the provider cannot tell them, nothing changes and the check tries again, so no file is ever announced without them. When the provider gave up on the content, the file becomes `failed` and `file_failed` is published; if the provider is told to prepare it again and manages to, such as a video encoded again at Bunny Stream, the next reading of its state (a notice, a refresh or a synchronisation) makes it `available` and publishes `file_available`. When the provider says the size or the duration changed, they are saved; `file_updated` is published only for a file that was already available. Each move of status is written only if the file still is where it was read, so two workers that read the same provider apart publish one fact.

## States

```text
   POST …/files
        │
        ▼
 ┌────────────────┐ content arrived ┌────────────┐ ready ┌───────────┐
 │ pending_upload │ ───────────────►│ processing │──────►│ available │
 └────────────────┘                 └────────────┘       └───────────┘
   │        │  ready at once (object stores)  ▲              │
   │        └─────────────────────────────────┘              │
   │ expires_at passed        provider gave up               │
   ▼                          (from either waiting state)    │
 ┌─────────┐                  ┌────────┐                     │
 │ expired │                  │ failed │── prepared again ──►│
 └─────────┘                  └────────┘                     │
                    DELETE, or gone at the provider ─────────┘
                                   │
                                   ▼
                        record removed, marks left
```

| State | Meaning | Read grants |
|---|---|---|
| `pending_upload` | The content has not arrived; it is waited for until `expires_at`, `UPLOAD_VERIFICATION_MAX_HOURS` after creation by the database clock | An order waits for it; the API answers `409 file_not_available` |
| `processing` | The content arrived and the provider is preparing it | An order waits for it; the API answers `409 file_not_available` |
| `available` | The content is at the provider and can be read | Allowed |
| `failed` | The provider refused the content (`upload_rejected`) or gave up preparing it (`provider_processing_failed`). The service does not try again by itself; a file the provider gave up preparing becomes `available` if the provider prepares it later, one whose content was refused never does | Refused |
| `expired` | The content did not arrive in time; what the provider reserved was removed | Refused |

A `pending_upload` file is never taken for deleted because the provider does not have its content yet: that is the normal state before the upload. A file in any other state that the provider no longer has is removed when the service finds out, with `file_deleted`.

The record of a new file is written before the provider reserves anything, with the check of its upload already queued. When the provider fails, what it reserved and the record are removed and the call fails; a process that stops half way leaves a record the check of its upload removes. A request that sends the content through the service claims the upload first: a second one gets `409 upload_in_progress`, and one that fails hands the upload back so that the content can be sent again, unless the provider refused it for good.

## Changing a file

`PATCH /v1/files/{uuid}` changes `name`, `folder` and `metadata`. `metadata` is replaced whole, not merged. Moving a file to another folder is changing its `folder`; `null` moves it to the root of the library. The folder is created in the service when it is new; at the provider nothing moves, because the folder of a file lives only in the service. `file_updated` is published with only the fields that really changed, each with its whole new value.

Batches change or delete up to 10,000 files in one call; up to 100 are done inside the call and more become a task. [Organise files](page:guides/organise-files) shows them.

## Replacing the content

There is no route to replace the content of a file. To store a new version, create a new file and delete the old one when the new one is `available`. Attachments, on the other hand, are replaced in place; see [Attachments](page:concepts/attachments).

## Deleting a file

`DELETE /v1/files/{uuid}` removes the record, its attachments, uploads and read grants, and publishes `file_deleted`, in one transaction with a `PROVIDER_OBJECT_DELETION` job; then it deletes the content and every attachment at the provider (the whole video at Bunny Stream) and cancels that job. Its read grants stop working at once. When the provider fails, the call answers `204` all the same and the job removes the content later, trying again until the provider confirms; if it never does, the job ends `FAILED` and raises `notification_generated`. Nothing is left at the provider waiting for a synchronisation.

Creating a file follows the same rule: as soon as the provider reserves the file, a `PROVIDER_ORPHAN_CLEANUP` job is queued, due ten minutes later by the database clock, and the transaction that finishes the file cancels it. When the process stops in between, the job removes what the provider reserved, so no video or object is left that no file owns.

The service leaves *deletion marks*: one by the library and the provider reference of the file, and one by its `uuid`. While they last, a late notice of the provider is ignored, a synchronisation does not adopt the file again and asking for the file answers `410 file_deleted` instead of `404`. A mark lasts `RETENTION_DELETED_RECORD_DAYS` (30 days by default) by the database clock: past its `expires_at` it no longer counts and retention sweeps it. Creating a new file with the same provider reference removes the mark.

A file also disappears without a call when its provider no longer has it: a refresh, a notice or a synchronisation that finds a file missing removes it in the same way, whatever its status but `pending_upload`, whose content is not expected yet. A synchronisation removes a file it did not list only once the provider confirms it does not have it; see [Synchronise a library](page:guides/synchronise-a-library).

## What each event says

| Event | Published when | It carries |
|---|---|---|
| `file_imported` | A synchronisation finds a file that was already at the provider | The sheet with its `status`, and the renditions and attachments when it is `available` |
| `file_created` | A file is created through the API | The sheet of the file: `uuid`, `library`, `folder`, `name`, `media_type`, `size_bytes`, `metadata`, and `media` once the provider has told it |
| `file_available` | The content is at the provider and can be read | The sheet, up to 16 renditions (`key`, `kind`, `has_audio`, `has_video`, `size_bytes`) and the attachments (`kind`, `key`, `language`, `origin`) |
| `file_failed` | The provider refused the content or gave up preparing it | The sheet and `failure` (`reason_code`, `message`) |
| `file_expired` | The content did not arrive before `expires_at` | The `uuid` and `library` of the file and `expired_at` |
| `file_updated` | A change through the API, or a new size or duration from the provider for an available file | The `uuid` and `library` of the file and `changes`: only what changed, with its new value |
| `file_deleted` | The file was deleted, through the API, a batch or because the provider no longer has it | The `uuid` and `library` of the file |

No event carries the content, a credential or an address of the provider. To read the content, a consumer asks for a read grant. Events have no agreed order: compare `fired_at` and apply only what is newer. [Events](page:reference/events) has an example of each.
