---
title: Attachments
summary: Captions, thumbnails and other small files kept next to a file, how they are named, where their content lives, how conditional writes protect the work of people, what an order does with them and which providers keep them.
order: 50
---

An *attachment* is a small file kept next to another file: a caption track of a video, a thumbnail, a transcript. Each one belongs to one file and is named by a *kind* and a *key*, such as `caption/es-auto` or `thumbnail/default`. Its content is kept at the provider, next to the content of the file; the service keeps its *sheet*, the record of what it is.

## What an attachment holds

| Field | Meaning |
|---|---|
| `kind` | The class of the attachment, such as `caption` or `thumbnail`: up to 40 characters, letters, digits, `_`, `.`, `:` and `-`, starting with a letter or digit |
| `key` | Its name inside the file and the kind, unique there: up to 120 characters of the same set |
| `label` | A name for people, such as `Español (auto)`, up to 255 characters, or `null` |
| `language` | One BCP 47 tag, `mul` when it mixes several languages, or `null` |
| `origin` | Who produced it: `manual` for a person, `generated` for an automatic process. `manual` when not given |
| `content_state` | `known` when the service wrote or read its content; `unknown` for one adopted from the provider and never read, or left uncertain by a write the provider failed half way. Reading it makes it `known` |
| `sha256` | The fingerprint of its content, computed by the service when it is written or read; `null` while `content_state` is `unknown` |
| `media_type` | The media type of its content, such as `text/vtt` or `image/jpeg` |
| `size_bytes` | The size of its content |
| `updated_at` | When it was last written |

The content is sent inside a JSON body, as text (`encoding: utf-8`, the default) or as base64 (`encoding: base64`) for binary content such as an image. Text may not hold a NUL character or broken UTF-16, and base64 must be base64 (groups of four characters, padding only at the end, line breaks allowed) of at least one byte: anything else answers `400` rather than storing what it would decode into. Once decoded it may hold at most 5 MiB; a larger one answers `422 attachment_too_large`.

## Captions and other kinds

The service gives no kind a special meaning, with one exception: Bunny Stream keeps only attachments of the kind `caption`, which it shows in its own player. Captions are the usual case:

| Use | Kind | Key | Language | Origin | Media type |
|---|---|---|---|---|---|
| A caption track written by a person | `caption` | `es` | `es` | `manual` | `text/vtt` |
| A caption track written by a captioning service | `caption` | `es-auto` | `es` | `generated` | `text/vtt` |
| A thumbnail | `thumbnail` | `default` | `null` | `manual` or `generated` | `image/jpeg` |

A file can have any number of attachments. The routes are `GET /v1/files/{uuid}/attachments` for the list, and `GET`, `PUT` and `DELETE /v1/files/{uuid}/attachments/{kind}/{key}` for one; `POST /v1/files/{uuid}/attachments/batch` writes up to 64 of one file at once.

## Where the content lives

| Module | Where |
|---|---|
| Object stores (`local`, `s3`, `gcs`, `azure-blob`, `webdav`, `bunny-storage`) | The key `files/<uuid>/attachments/<kind>/<key>` under the prefix of the library, or `.file-manager/attachments/<fingerprint>/<kind>/<key>` for a file adopted by a synchronisation |
| `bunny-stream` | A caption of the video, with the key as its language code and the label as its name. Its content is read back from the delivery network of `cdn_hostname`, which reading needs |

Reading an attachment's content goes to the provider each time; the sheet is read from the service.

## Conditional writes

A write can carry a condition, so that nobody overwrites what they did not mean to:

| Header | Body field in a batch | The write goes on only if |
|---|---|---|
| `If-None-Match: *` | `if_none_match: "*"` | The attachment does not exist yet |
| `If-Match: "<etag>"` | `if_match: "<sha256>"` | The attachment exists and its fingerprint is this one, that is, nobody changed it since it was read |
| `If-Match: *` | | The attachment exists |
| `If-None-Match: "<etag>"` | | The fingerprint of the attachment is not this one |

The headers follow RFC 9110: each may list several entity tags separated by commas; `If-Match` compares strongly, so a weak `W/` tag never matches it, and `If-None-Match` weakly. A read with `If-None-Match` naming the ETag of the attachment answers `304` without a body.

The *ETag* of an attachment is its `sha256` in double quotes. It comes in the `ETag` header of every read and write. A condition that does not hold answers `412 precondition_failed` and nothing is written; in a batch, that item is reported as `precondition_failed` and the others are written. The conditions are checked with the row of the file locked, and the lock is held until the content is at the provider and the sheet is saved: of two writers that both ask for `If-None-Match: *`, one writes and the other gets `412`. When the provider fails half way through a batch, the attachments it had just created are removed again, those it may have overwritten become `content_state: unknown`, and no other sheet changes.

This is how an automatic process writes its own attachments without ever replacing the work of a person:

1. read the sheet of the attachment;
2. if there is none, write with `If-None-Match: *`;
3. if there is one with `origin: generated`, write with `If-Match` and its ETag;
4. if there is one with `origin: manual`, leave it.

If a person writes the attachment between the read and the write, the condition fails and nothing is overwritten.

## Attachments written by order

A service on the bus can send the order `store_attachment` instead of calling the API. Its field `replace` says what to do when the attachment is already there, and the service turns it into the conditions above, checked when the attachment is written:

| `replace` | No attachment | One with `origin: generated` | One with `origin: manual` |
|---|---|---|---|
| `always` | Written | Written | Written |
| `generated_only` | Written | Written, only if unchanged since it was checked | Refused: `manual_exists` |
| `never` | Written | Refused: `exists` | Refused: `exists` |

Whatever `replace` says, an order asked for (`fired_at`) before the write the attachment holds, by another order or through the API, is refused with `superseded`: orders may arrive in any order, and the newest wins.

If someone changes the attachment between the check and the write, the check is made again on what is there now, up to three times. The order is answered once with `attachment_stored`, which then carries the `request` and `requester` of the order, or with `attachment_refused` and a `reason_code`. [Events and orders](page:guides/events-and-orders) shows the messages.

## Events

| Event | Published when | It carries |
|---|---|---|
| `attachment_stored` | An attachment is stored or replaced through the API and its fingerprint, origin or language changed; or always, when it answers `store_attachment` | The file (`uuid`, `library`) and the attachment (`kind`, `key`, `language`, `origin`, `sha256`), plus `request` and `requester` for an order |
| `attachment_removed` | An attachment is removed | The file and the attachment (`kind`, `key`, `language`, `origin`) |

`file_available` also lists the attachments of the file when it becomes available. No event carries the content of an attachment.

## Attachments found at the provider

A synchronisation of a Bunny Stream library adopts the captions it finds on each video: kind `caption`, the language code as the key, the code without a final `-auto` as the language, `origin: generated` when the key ends in `-auto` and `manual` otherwise. Their fingerprint is unknown until they are written again, so they carry no ETag. In the object stores, a synchronisation does not adopt attachments.

## Deleting

`DELETE /v1/files/{uuid}/attachments/{kind}/{key}` deletes the content at the provider and the sheet, and publishes `attachment_removed`. With `If-Match`, it deletes only an attachment whose fingerprint is that one, and answers `412 precondition_failed` otherwise. Deleting a file deletes all its attachments with it.
