---
title: Manage attachments
summary: How to store, read, list, replace and delete the captions, thumbnails and other attachments of a file, with conditions that keep anyone from overwriting what they did not mean to, one by one or several at once.
order: 60
---

An attachment is a small file kept next to a file, named by a kind and a key, such as the caption `caption/es` or the thumbnail `thumbnail/default`. This guide stores, reads and deletes them. [Attachments](page:concepts/attachments) explains the model. Reading needs `files:read`; writing and deleting, `attachments:write`. The module of the library must keep attachments: every module does, and Bunny Stream keeps only captions.

```bash
export FM=https://files.example.org
export AUTH="authorization: Bearer fmk_attachments.…"
export FILE=0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e
```

## Store a caption

```bash
curl -i -H "$AUTH" -H "content-type: application/json" -H "if-none-match: *" -X PUT \
  $FM/v1/files/$FILE/attachments/caption/es -d '{
  "label": "Español", "language": "es", "origin": "manual", "media_type": "text/vtt",
  "content": "WEBVTT\n\n00:00:01.200 --> 00:00:04.380\nBienvenidos a la primera sesión del curso.\n"
}'
```

| Part | Meaning |
|---|---|
| `caption/es` in the path | The kind and the key. The kind is at most 40 characters and the key 120, of letters, digits, `_`, `.`, `:` and `-` |
| `if-none-match: *` | Store it only if it does not exist yet. Optional |
| `label` | A name for people. Optional |
| `language` | A BCP 47 tag, or `mul` for several languages. Optional |
| `origin` | `manual` (a person) or `generated` (an automatic process); `manual` when left out |
| `media_type` | The media type of the content. Required |
| `content` | The content, as text. Required |
| `encoding` | `utf-8` (default) or `base64` for binary content |

```text
HTTP/1.1 201 Created
etag: "3f92e7c96a4e84bde28073ba683eeb359d577a8d07e0cc2f1326952424791776"
content-type: application/json
```

```json
{
  "kind": "caption",
  "key": "es",
  "label": "Español",
  "language": "es",
  "origin": "manual",
  "sha256": "3f92e7c96a4e84bde28073ba683eeb359d577a8d07e0cc2f1326952424791776",
  "media_type": "text/vtt",
  "size_bytes": 82,
  "updated_at": "2026-12-11T09:02:18.300Z"
}
```

The answer is `201` the first time and `200` when it replaces one. The `etag` is the fingerprint of the content, quoted; keep it to replace the attachment safely later. `attachment_stored` is published when the content, the origin or the language changed.

## Store a thumbnail

Binary content goes in base64:

```bash
curl -H "$AUTH" -H "content-type: application/json" -X PUT $FM/v1/files/$FILE/attachments/thumbnail/default -d "{
  \"origin\": \"generated\", \"media_type\": \"image/jpeg\", \"encoding\": \"base64\",
  \"content\": \"$(base64 -w0 thumbnail.jpg)\"
}"
```

Once decoded, an attachment holds at most 5 MiB; a larger one answers `422 attachment_too_large`. The JSON body as a whole is also limited by `BODY_LIMIT_BYTES`.

## Read an attachment

The same address gives the sheet or the content, depending on `Accept`:

| `Accept` | Answer |
|---|---|
| Absent, or one that includes `application/json` | The sheet, as JSON |
| Any other, such as `text/vtt` or `*/*` | The content, with its own media type, read from the provider |

```bash
curl -H "$AUTH" -H "accept: application/json" $FM/v1/files/$FILE/attachments/caption/es
curl -H "$AUTH" -H "accept: text/vtt" $FM/v1/files/$FILE/attachments/caption/es
```

Both carry the `etag`. curl sends `Accept: */*` when it is not told otherwise, so it receives the content.

List the attachments of a file, sorted by kind and key, all of them or only those of one kind:

```bash
curl -H "$AUTH" $FM/v1/files/$FILE/attachments
curl -H "$AUTH" "$FM/v1/files/$FILE/attachments?kind=caption"
```

The answer is one HAL page of the matching attachments, sorted by kind and key: `data`, `pagination` and `_links`, asked with `page` and `limit` (50 by default, up to 200). Any other parameter answers `400 invalid_request`. `GET /v1/files/{uuid}?include=attachments` gives the same list inside the file.

## Replace without overwriting anyone

To replace an attachment only if nobody changed it since you read it, send its ETag in `If-Match`:

```bash
curl -H "$AUTH" -H "content-type: application/json" \
  -H 'if-match: "3f92e7c96a4e84bde28073ba683eeb359d577a8d07e0cc2f1326952424791776"' -X PUT \
  $FM/v1/files/$FILE/attachments/caption/es -d '{ "language": "es", "origin": "manual", "media_type": "text/vtt", "content": "WEBVTT\n\n…" }'
```

| Condition | Holds when | Otherwise |
|---|---|---|
| `If-None-Match: *` | The attachment does not exist | `412 precondition_failed`, nothing written |
| `If-Match: "<etag>"` | It exists and its fingerprint is this one | `412 precondition_failed`, nothing written |
| None | Always | |

An automatic process that must never replace the work of a person reads the sheet first and then:

| What it finds | What it sends |
|---|---|
| Nothing | `If-None-Match: *` |
| `origin: generated` | `If-Match` with its ETag |
| `origin: manual` | Nothing: it leaves it |

A service on the bus gets the same with the order `store_attachment` and `replace: generated_only`; see [Events and orders](page:guides/events-and-orders).

## Store several at once

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/files/$FILE/attachments/batch -d '{
  "items": [
    { "kind": "caption", "key": "en-auto", "label": "English (auto)", "language": "en", "origin": "generated",
      "media_type": "text/vtt", "content": "WEBVTT\n\n…", "if_none_match": "*" },
    { "kind": "caption", "key": "es-auto", "label": "Español (auto)", "language": "es", "origin": "generated",
      "media_type": "text/vtt", "content": "WEBVTT\n\n…", "if_match": "d84773edb94ff901a04f96429e72e2d398806fa01eaa33333a03c6ae69c0fd9e" }
  ]
}'
```

```json
{
  "results": [
    { "kind": "caption", "key": "en-auto", "status": "stored", "sha256": "bb1b0e556a1439bc02a39c1d971b84da35f04f52f5202c1b6e2aa6af0325aba0" },
    { "kind": "caption", "key": "es-auto", "status": "precondition_failed" }
  ]
}
```

Up to 64 items of one file, each with its own condition in `if_none_match` or `if_match` (the fingerprint, quoted or not). An item whose condition fails is reported as `precondition_failed` and the others are stored, all in one transaction for their sheets and events. The same kind and key twice in one batch answers `400`. An item too large or of a kind the provider does not keep fails the whole call.

## Delete an attachment

```bash
curl -H "$AUTH" -X DELETE $FM/v1/files/$FILE/attachments/caption/en-auto
```

The answer is `204`: the content is deleted at the provider, the sheet in the service, and `attachment_removed` is published.

To delete it only if nobody changed it since you read it, send its ETag:

```bash
curl -H "$AUTH" -H 'if-match: "bb1b0e556a1439bc02a39c1d971b84da35f04f52f5202c1b6e2aa6af0325aba0"' -X DELETE \
  $FM/v1/files/$FILE/attachments/caption/en-auto
```

If the fingerprint differs, the answer is `412 precondition_failed` and nothing is deleted.

## Bunny Stream

A Bunny Stream library keeps only attachments of the kind `caption`, as captions of the video in Bunny's player:

- the key becomes the language code of the caption at Bunny, so use the language, such as `es` or `es-auto`;
- the label becomes its name at Bunny, or the key when there is no label;
- reading the content needs the setting `cdn_hostname` of the library, and reads the `.vtt` file from the delivery network.

Any other kind answers `422 attachment_kind_not_supported`.

## What can go wrong

| Answer | Cause | What to do |
|---|---|---|
| `400 invalid_request` | A kind or key with characters not allowed, a field not in the contract, a pair repeated in a batch | `detail` names the problem |
| `404 not_found` | The file or the attachment does not exist, or the credential may not see the library | Check the `uuid`, the kind and the key |
| `412 precondition_failed` | The condition did not hold: the attachment exists, or it changed | Read it again and decide |
| `422 attachment_too_large` | More than 5 MiB once decoded | Make it smaller |
| `422 attachment_kind_not_supported` | Bunny Stream and a kind other than `caption` | Keep it in another library, or as a caption |
| `422 library_setting_missing` | Reading a caption of a Bunny Stream library without `cdn_hostname` | Set `cdn_hostname` |
| `501 not_supported` | The module does not keep attachments | Not the case for any module of this version |
| `502 provider_error` | The provider did not store or return the content | Try again |
