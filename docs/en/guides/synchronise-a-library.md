---
title: Synchronise a library
summary: How to bring a library in line with its provider when files were created, changed or deleted there outside the service, what a synchronisation adopts, updates and removes, how to follow it and what to avoid while it runs.
order: 70
---

What the service creates is recorded as it is created, so a library used only through the service never needs a synchronisation. A *synchronisation* is for the other cases: a bucket that already held files when it was registered, or files added, changed or deleted directly at the provider. It is asked for through the API and never runs on its own. It needs `libraries:admin` and a module with `listing`, which every module of this version has.

```bash
export FM=https://files.example.org
export AUTH="authorization: Bearer fmk_admin.…"
```

## 1. Ask for it

```bash
curl -H "$AUTH" -X POST $FM/v1/libraries/s3/media-example/sync
```

```json
{
  "uuid": "84655405-73b4-40cc-8774-c8105ffd94ce",
  "kind": "library_sync",
  "status": "queued",
  "progress": { "total": null, "done": 0, "failed": 0 },
  "result": null,
  "created_at": "2026-12-11T08:30:00.000Z",
  "finished_at": null
}
```

The answer is `202` with a task. If a synchronisation of the library is already `queued` or `running`, the answer is that one, and nothing new starts.

## 2. Follow it

```bash
curl -H "$AUTH" $FM/v1/tasks/84655405-73b4-40cc-8774-c8105ffd94ce
```

```json
{
  "uuid": "84655405-73b4-40cc-8774-c8105ffd94ce",
  "kind": "library_sync",
  "status": "completed",
  "progress": { "total": 1016, "done": 1016, "failed": 0 },
  "result": { "created": 12, "updated": 3, "deleted": 1 },
  "created_at": "2026-12-11T08:30:00.000Z",
  "finished_at": "2026-12-11T08:30:12.000Z"
}
```

`progress.done` grows by the number of objects of each page read; `result` holds how many files were adopted (`created`), brought in line (`updated`) and removed (`deleted`). At the end, `library_synchronised` is published with the library, the `uuid` of the task and those counts. Reading the task needs `files:read` and the identity that asked for it, or one that sees every library.

## What it does

The worker reads the library page by page, with the largest page the provider lists (1000 objects for most modules, 5000 for Azure), one job per page, each page in its own transaction.

| What it finds | What it does | Events |
|---|---|---|
| A file the service does not know, and no deletion mark for it | Adopts it: a new record with a new `uuid`, `available` when the provider says it is complete | `file_imported`, with the `status` of the file |
| A file the service knows | Applies the state the provider gives now: name, size, duration, availability | Only for a real difference: `file_available` or `file_updated` |
| The attachments of a known file, when the provider lists all of them (`bunny-stream`) | Stores the new ones, updates the label and language of the changed ones, removes those the provider no longer has. An attachment written after the page was read is left alone | `attachment_stored`, `attachment_removed` |
| A file deleted through the service, still marked | Leaves it out: a deleted file is never brought back | None |
| At the end, an `available` file created before the synchronisation started that no page listed | Removes it and leaves a deletion mark | `file_deleted` |
| At the end, a `pending` file that no page listed | Keeps it: its content is still arriving, by an upload or a copy | None |
| At the end of a scheduled synchronisation, more files to remove than `LIBRARY_SYNC_MAX_DELETE_PERCENT` of the `available` ones | Removes none: that is more likely a fault of the provider than a person deleting. The task ends `completed` with `deletions_withheld`; ask for a synchronisation to remove them | `notification_generated`, kind `library_sync_deletions_withheld` |

Adopting a page costs no extra call to the provider: the listing already tells everything. A synchronisation of a library where nothing changed publishes only `library_synchronised`.

How an adopted file is named:

| Module | `name` | `folder` | Attachments adopted |
|---|---|---|---|
| Object stores | The last part of its key | The rest of the key, or none at the root | None |
| `bunny-stream` | The title of the video | None | Its captions, as `caption/<language code>`, `generated` when the code ends in `-auto` |

Keys under `.file-manager/`, keys ending in `/` and attachment keys of the service's own layout are not taken for files. The media type of an object comes from the store, or from the extension of its name when the store does not give it, and is `application/octet-stream` when neither tells. Languages and metadata of an adopted file start empty.

## On its own, on a schedule

With `LIBRARY_SYNC_INTERVAL_MINUTES` above `0`, the worker synchronises every library whose provider lists its files once per interval, so that what someone changes or deletes at the provider by hand (a video deleted or renamed in Bunny, a caption added or removed) reaches the service and its consumers without anyone asking. A library is left alone while one of its synchronisations is queued or running, and until an interval has passed since the last one started, whoever asked for it. These tasks are created by `scheduler`. Bunny Stream sends no notice when a video is deleted, so this is the way such deletions arrive.

## How long it takes

A study synchronised a library of 2000 files created outside the service, on the local disk module of a laptop: the first synchronisation, adopting every file and publishing 4000 events, took 5.0 seconds; a second one, with nothing changed, 1.4 seconds and one event. With a cloud provider, each page also costs the time of one listing call. [Performance](page:studies/performance) describes the measurement.

## Synchronise a single file

`POST /v1/files/{uuid}/refresh` reads one file at its provider in one call, without going through the library; see [Organise files](page:guides/organise-files). It brings a known file in line; it does not adopt new ones.

## What can go wrong

| What you see | Cause | What to do |
|---|---|---|
| `501 not_supported` | The module has no `listing` | Not the case for any module of this version |
| `404 not_found` | The library is not registered, or the credential may not see it | Check the provider and the `external_id` in the address |
| The task ends `failed` with `reason: retries_exhausted` | A page failed every attempt, usually because the provider did not answer | Look at the log of provider calls; ask again |
| The task ends `failed` with `reason: the library was removed` | The library was removed while it ran | Nothing to do |
| The task stays `queued` | No worker runs, or the worker is busy with other synchronisations: one start runs at a time | Check the worker and the queue |
| Files you expected are not adopted | They were deleted through the service within `RETENTION_DELETED_RECORD_DAYS` | Upload them again through the service |
