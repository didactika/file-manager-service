---
title: Receive provider notices
summary: How to have Bunny Stream tell the service when a video is ready, through a signed notice, what the service checks, what it does with a notice and what to do when notices do not arrive.
order: 80
---

A *provider notice* (a webhook) is a message a provider sends to the service when something happens to a file, such as a video that finished encoding. Without notices, the service still learns that the content arrived, by checking the provider every few seconds while the file is new; with them, it learns at once and spends no calls on checking. In this version only Bunny Stream sends notices, the only module with the capability `webhooks`.

A notice is only a hint. The service checks its signature, queues a job, and the job reads the real state of the file from the provider before anything is published. A forged or repeated notice costs, at most, one call to the provider.

## The short way: let the service set it

When the service has the key of the Bunny account (`BUNNY_ACCOUNT_KEY`), nothing below is needed. A video library registered through `POST /v1/providers/bunny-stream/video-libraries` or `POST /v1/providers/bunny-stream/video-libraries/{id}/registration` gets its webhook set at Bunny to the address of this service, and the service keeps the read-only key of the library, which is the key Bunny signs its notices with. For a library registered before, or registered with `"webhook": false`:

```bash
curl -H "$AUTH" -X PUT $FM/v1/providers/bunny-stream/video-libraries/100001/webhook
```

```json
{
  "webhook_url": "https://files.example.org/v1/providers/bunny-stream/webhooks/100001",
  "library": {
    "provider": "bunny-stream",
    "external_id": "100001",
    "name": "Example library",
    "bunny_stream": { "library_id": "100001", "api_url": "https://video.bunnycdn.com", "tus_url": "https://video.bunnycdn.com/tusupload", "cdn_hostname": "vz-example-100.b-cdn.example.org", "cdn_scheme": "https", "webhook_signature_header": "x-bunnystream-signature" },
    "capabilities": ["direct_upload", "resumable_upload", "signed_urls", "renditions", "attachments", "webhooks", "copy_from_url", "listing"],
    "credentials": {
      "fields": [
        { "name": "api_key", "source": "value", "set_at": "2026-12-11T08:00:00.000Z", "last4": "mple" },
        { "name": "webhook_secret", "source": "value", "set_at": "2026-12-11T08:05:00.000Z", "last4": "nly0" }
      ]
    },
    "created_at": "2026-12-11T08:00:00.000Z",
    "updated_at": "2026-12-11T08:05:00.000Z"
  }
}
```

The rest of this guide does the same by hand, for a service without the account key.

## 1. Give the library a signing secret

```bash
export FM=https://files.example.org
export AUTH="authorization: Bearer fmk_admin.…"
```

The call needs `libraries:admin`. Choose a long random secret and set it as the credential `webhook_secret` of the library:

```bash
openssl rand -hex 32 > etc/compose/secrets/providers/bunny-stream-100001-webhook
curl -H "$AUTH" -H "content-type: application/json" -X PUT $FM/v1/libraries/bunny-stream/100001/credentials -d '{
  "credentials": { "webhook_secret": "secret:bunny-stream-100001-webhook" }
}'
```

The other credentials of the library stay as they were.

## 2. Tell Bunny where to send notices

In the settings of the video library at Bunny, set the address of notices to:

```text
https://files.example.org/v1/providers/bunny-stream/webhooks/100001
```

| Part | Meaning |
|---|---|
| `https://files.example.org` | `PUBLIC_BASE_URL`: the API must be reachable from the internet at this address |
| `bunny-stream` | The module |
| `100001` | The `external_id` of the library in the service: the id of the video library at Bunny, `bunny_stream.library_id` |

Use the same secret as the signing secret of the notices at Bunny.

## 3. What the service checks

| Check | When it fails |
|---|---|
| The module of the address has a registered library with that `external_id` | `404 not_found` |
| The module is turned on and has `webhooks` | `422 provider_not_available` or `501 not_supported` |
| The header named by the setting `webhook_signature_header` (`x-bunnystream-signature` by default) holds the HMAC-SHA256 of the body, exactly as it arrived, with `webhook_secret`, in hexadecimal, with or without a leading `sha256=`; compared in constant time | `401 invalid_signature`, written to the audit log |
| The body is JSON, its `VideoLibraryId` is the `library_id` of the library and it names a video in `VideoGuid` | `401 invalid_signature` |
| A library without `webhook_secret` | Every notice answers `401 invalid_signature` |

A notice that passes answers `202 Accepted` with `{ "accepted": true }` and queues a `PROVIDER_NOTIFICATION` job for that video. If a job for the same video is already waiting, no second one is queued.

## 4. What the job does

The worker reads the video from Bunny and applies its state, as for any check:

| What it finds | What happens |
|---|---|
| The video is encoded and the file was `pending_upload` or `processing` | The file becomes `available`; `file_available` is published |
| The size or the duration changed on an available file | `file_updated` is published with the new values |
| Bunny no longer has the video of an available file | The file is removed; `file_deleted` is published |
| The video is not a file the service knows | Nothing: a synchronisation adopts it |
| The file was deleted through the service | Nothing: the notice is ignored |

## Check that notices arrive

| Where | What to look for |
|---|---|
| `GET /v1/operations/queue` | `PROVIDER_NOTIFICATION` jobs appearing as videos finish |
| `operations.audit_log` | Rows with `subject` `provider:bunny-stream` and `result` `unauthorized`, for notices refused |
| The log of the API | Requests to `/v1/providers/bunny-stream/webhooks/…` |

| Symptom | Cause | What to do |
|---|---|---|
| Every notice answers `401` | No `webhook_secret`, a different secret at Bunny, another header name, or a proxy that changes the body | Set the same secret on both sides; set `webhook_signature_header` to the header Bunny sends; let the body through unchanged |
| Notices answer `404` | The address does not end in the `external_id` of a library of the module, or still ends in a name the library had in an earlier version | Use `/webhooks/<external id>`: for Bunny Stream, the id of the video library. `PUT /v1/providers/bunny-stream/video-libraries/{id}/webhook` sets it again at Bunny |
| No notice ever arrives | Bunny cannot reach `PUBLIC_BASE_URL` | Open the route to the API from the internet. Files still become available through the checks of the worker |
| Too many requests | Notices count towards `RATE_LIMIT_PER_MINUTE` per address | Raise the limit if Bunny sends more than it allows |
