---
title: Grants
summary: The two kinds of grant, upload grants and read grants, what each lets its holder do, how long it lives, how a read is redirected to the provider or streamed, and how grants are revoked and kept.
order: 40
---

A *grant* is a permission that works without a credential of the API: whoever holds it may do one thing, for a limited time. The service hands out two kinds. An *upload grant* lets a client send the content of one new file. A *read grant* lets anyone who holds it read one rendition of one file.

## Upload grants

An upload grant comes in the answer of `POST /v1/libraries/{provider}/{external_id}/files`:

```json
{
  "protocol": "put",
  "url": "https://media-example.s3.example.org/videos/files/0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e/content?X-Amz-…",
  "headers": { "content-type": "video/mp4" },
  "expires_at": "2026-12-11T09:58:00.000Z"
}
```

| Field | Meaning |
|---|---|
| `protocol` | `put`: one `PUT` of the whole content to `url`. `tus`: a TUS upload, resumable after a cut. The contract also names `multipart`, which no module of this version hands out |
| `url` | Where to send the content: a signed address of the provider, or `PUT /v1/uploads/{token}` of the service |
| `headers` | The headers to send with the upload, as the module computed them |
| `expires_at` | When it stops working: `UPLOAD_GRANT_SECONDS` after the creation (one hour by default) |

What the holder of an upload grant can do depends on its kind:

| Kind | Modules | Lets its holder |
|---|---|---|
| Signed `PUT` of the store | `s3`, `gcs`, `azure-blob` | Write the one key of the file, with the media type given, until it expires. The address is signed with the credentials of the library; the credentials never reach the client |
| TUS signature | `bunny-stream` | Upload the one video reserved for the file, until it expires. The signature is a SHA-256 of the library, its API key, the expiry and the video; the API key itself never reaches the client |
| Address of the service | `local`, `webdav`, `bunny-storage` | Send the content of the file once. The token is 256 random bits; the service keeps only its SHA-256 |

An upload grant is the only address signed by a provider that the API ever returns. It is not kept by the service after the file is created, except as the fingerprint of the token of an upload through the service, which is deleted when the upload ends, or by retention after it has expired.

## Read grants

A read grant is an address of the service:

```text
https://files.example.org/v1/content/l2ObDTyviJdVwMfE7qxNF0KI1PiZWx91X7ZySamEJu8
```

It lets whoever holds it read one rendition of one file, with no other credential, while it is valid. It is created in two ways:

| Way | Who | Answer |
|---|---|---|
| `POST /v1/files/{uuid}/grants` | A client with `grants:create` on the library of the file | `201` with the grant and its `url` |
| The order `issue_read_grant` | Another service, through the bus | The event `read_grant_issued`, with the `url` sealed for that service when its key is known |

A grant is created only for an `available` file, for a rendition the file has: `original` by default, or the key of another rendition, such as `play_720p` of Bunny Stream. `rendition` may also be `audio`, through the API or the order: the service picks the lightest rendition with audio, audio-only renditions first, then the renditions derived from the original (the smallest known size first, then the lowest picture height the provider tells), and the original last. A provider can list a rendition it does not serve, such as one whose encoding was left broken, so when there is more than one the service reads one byte of each, in that order, and gives the first that answers within five seconds; when none does it gives the lightest, and whoever reads it sees the failure. This works the same with every provider. It looks only at what every provider can tell, never at the names of the renditions, so whoever asks for `audio` does not need to know the provider.

### Its life

| Property | Set by | Default | Limit |
|---|---|---|---|
| Expiry | `expires_in_seconds` | `READ_GRANT_MAX_SECONDS` (one day) | At least 60 seconds; anything above `READ_GRANT_MAX_SECONDS` is cut to it |
| Uses | `max_uses` | No limit (`null`) | From 1 to 1,000,000 |
| Revocation | `DELETE /v1/grants/{uuid}` with `grants:create`, by whoever may see the file; or the order `revoke_read_grant`, only for the grants an order of the same requester, signed alike, was issued | | Takes effect at once; revoking again keeps the first time |

The token is 256 random bits. The service keeps only its SHA-256, so the `url` is shown once, in the answer that creates it, and cannot be read again. A grant is listed nowhere; keep its `uuid` to read it with `GET /v1/grants/{uuid}` or revoke it. Its `status` (`active`, `revoked`, `expired`, `exhausted`) and its `expires_at` are computed by the clock of the database, never of the host that answers.

### What a use does

A use is a `GET` of the address. The service:

1. reads the grant and its status, and refuses it when it no longer works;
2. prepares the answer: when the provider can sign an address for this library and rendition, it asks for one that lives `READ_URL_SECONDS` (five minutes by default) and never beyond the expiry of the grant; otherwise it opens the content at the provider;
3. only then counts the use, in one database statement that adds one to `uses` only if the grant is not revoked, not expired and has uses left, so two readers racing for the last use cannot both win, and a provider that fails spends no use;
4. answers `302 Found` with `Location` set to the signed address, or streams the content with its media type and, when known, its length.

```text
reader ──GET /v1/content/{token}──► api ──read status──► PostgreSQL
                                     │
              signs ─────────────────┤──────────── cannot sign
                │                                      │
        sign an address                      open the content
                │                                      │
          UPDATE uses+1 WHERE valid ◄──────────────────┘
                │                                      │
        302 Location: signed address           200, content streamed
```

A redirect counts one use, whatever the reader does with it. A reader that follows it reads from the provider, and asks the provider for ranges, so a video player can jump to any moment. The signed address lives only a few minutes: a player that needs the content longer asks the grant again, which spends another use. Set `max_uses` with that in mind, or leave it unlimited.

A stream also counts one use, and serves one range of bytes when `Range` asks for one (`206`), so a video player can jump to any moment there too; a range outside the content answers `416` and spends no use, and several ranges or another unit are ignored and the whole content is sent. `HEAD` on the address checks the grant and tells the type and size of the content without spending a use, so a link preview or a player that probes the address does not use up a grant of one use. A stream is cut when the reader goes away, when the grant expires and when it is revoked, which is checked every `GRANT_STREAM_CHECK_SECONDS` while the content flows, and when no byte comes from the provider for `PROVIDER_IDLE_TIMEOUT_MS`.

A provider never redirects to an address without a signature and an expiry: such an address would outlive the expiry and the revocation of the grant. A library that cannot sign is streamed instead.

| Module | A read is |
|---|---|
| `s3`, `gcs`, `azure-blob` | A redirect to a signed `GET` of the store |
| `bunny-stream` | A redirect to the delivery network of `cdn_hostname`, signed with `token_key`, when the library has it; streamed through the service otherwise |
| `bunny-storage` | A redirect to a signed address of the pull zone when `pull_zone_url` and `token_key` are set; streamed through the service otherwise |
| `local`, `webdav` | Streamed through the service |

The capabilities of a library (`GET /v1/libraries/{provider}/{external_id}`) say `signed_urls` only when that library can sign.

### When it no longer works

| Answer | `code` | `reason` | When |
|---|---|---|---|
| `404` | `grant_not_found` | | No grant has this token, or the token is not well formed |
| `410` | `grant_gone` | `revoked` | It was revoked |
| `410` | `grant_gone` | `expired` | `expires_at` has passed |
| `410` | `grant_gone` | `exhausted` | It was used `max_uses` times |
| `410` | `grant_gone` | `file_unavailable` | Its file is no longer available |
| `502` | `provider_error` | | The provider refused the read in a way trying again does not change, such as a 403 of a pull zone |
| `503` | `provider_unavailable` | | The provider failed in a way that may pass; `Retry-After` says when to try again |

Deleting the file deletes its grants, and their addresses answer `404`. A provider that fails is never answered as a missing file.

## What a grant does not do

- A read grant reads; it cannot change, delete or list anything, and it reaches one rendition of one file.
- It does not reveal the credentials of the provider. The address it redirects to is signed for minutes, and no event carries one.
- An upload grant cannot be used to write any other key, video or file.

## How long grants are kept

Read grants stay in `file_manager.access_grant` for `RETENTION_GRANT_DAYS` (seven days by default) after their revocation or expiry, then retention deletes them. Pending uploads are deleted by the first run of retention after they expire. Every use, refused or not, stays in the audit log for `RETENTION_AUDIT_DAYS`.
