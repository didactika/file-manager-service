---
title: Errors
summary: Every problem code the HTTP API answers and every reason code of the answers to orders and of the alerts, what each means, whether it is worth trying again and what to do.
order: 40
---

The service reports failures in two ways: an HTTP call refused with a *problem*, and an order on the bus answered with a *reason code*. A background job that runs out of attempts also raises an alert with a reason code. This page lists all of them.

## The shape of a problem

Every refused call answers with the content type `application/problem+json`:

```json
{
  "type": "https://files.example.org/problems/grant-gone",
  "title": "Gone",
  "status": 410,
  "code": "grant_gone",
  "detail": "The read grant expired.",
  "reason": "expired"
}
```

| Field | Meaning |
|---|---|
| `type` | Built from the code: `PUBLIC_BASE_URL`, then `/problems/`, then the code with `_` written as `-` |
| `title` | Built from the HTTP status, the same for every code of that status. See the table below |
| `status` | The HTTP status |
| `code` | A stable code, written for programs. Decide on this field |
| `detail` | What happened, in words. It may change between versions, and is left out when there is nothing to add |
| `reason` | Only with some `410`: why the object no longer works, as a short code to decide on |

A `503` and a `429` also carry the header `Retry-After`, in seconds.

| Status | `title` |
|---|---|
| 400 | `Invalid request` |
| 401 | `Unauthorized` |
| 403 | `Forbidden` |
| 404 | `Not found` |
| 409 | `Conflict` |
| 410 | `Gone` |
| 412 | `Precondition failed` |
| 413 | `Payload too large` |
| 414 | `URI too long` |
| 415 | `Unsupported media type` |
| 416 | `Range not satisfiable` |
| 422 | `Unprocessable request` |
| 429 | `Too many requests` |
| 501 | `Not supported` |
| 502 | `Provider error` |
| 503 | `Unavailable` |
| Any other status of 500 or more | `Internal error` |
| Any other status under 500, such as 405 | `Error` |

A problem never carries a stack trace, internal data or the message of a provider.

## Problem codes

| Status | `code` | Meaning | Try again? | What to do |
|---|---|---|---|---|
| 400 | `invalid_request` | A body, path or query does not match the contract, holds a field that is not in it, a `uuid` is not a uuid, a cursor was not written by the service, where a new library is at its provider has spaces or slashes, the block of a provider is missing, is another provider's or holds an unknown setting, a credential name is unknown, a required credential is missing, a key would leave a local library, a `prefix` has an empty, `.` or `..` part, a text has a NUL character or broken UTF-16, `page` or `limit` is not written in decimal digits, a list filter cannot be applied (`folder`, `media_type`), base64 content is not base64, or the address itself is malformed. `detail` names the first problem | No | Correct the call |
| 401 | `unauthorized` | No credential, or one that is unknown, wrong, expired or disabled | No | Check the key or token, and the keys file |
| 401 | `invalid_signature` | A provider notice whose signature does not match its body | No | Check the `webhook_secret` of the library and the header |
| 403 | `insufficient_scope` | The credential lacks the scope of the route, named in `detail` | No | Use a credential with that scope |
| 403 | `forbidden` | Refused by the framework before the service | No | Check the call |
| 404 | `not_found` | The library, file, folder, attachment, rendition, task, upload or content does not exist, or the credential may not see it; also an unknown route | No | Check the identifier and the libraries of the credential |
| 404 | `grant_not_found` | No read grant has this token or `uuid`, or its file may not be seen | No | Check the token |
| 405 | `method_not_allowed` | The route does not take that method | No | Use the method of the contract |
| 409 | `library_exists` | That bucket, container, zone, folder or video library of the provider is already registered | No | Change it with `PATCH` |
| 409 | `file_not_available` | A read grant for a file whose content has not arrived | Yes, later | Wait for `file_available` |
| 409 | `file_already_available` | An upload through the service for a file whose content already arrived | No | Create a new file for new content |
| 409 | `upload_in_progress` | An upload through the service while another request sends the same one | Yes, after the other ends | Send it from one place; when the other fails, send again |
| 409 | `folder_not_empty` | A folder that still holds files, directly or below | No | Move or delete its files first |
| 410 | `grant_gone` | The read grant no longer works; `reason` is `expired`, `revoked`, `exhausted` or `file_unavailable` | No | Ask for a new grant |
| 410 | `file_deleted` | The file was deleted, within `RETENTION_DELETED_RECORD_DAYS`; `reason` is `deleted` | No | Nothing: it is gone |
| 412 | `precondition_failed` | `If-Match` or `If-None-Match` of an attachment did not hold | No | Read it again and decide |
| 413 | `payload_too_large` | An upload through the service over `PROXY_UPLOAD_MAX_BYTES`, or a JSON body over `BODY_LIMIT_BYTES` | No | Send less, or raise the limit |
| 414 | `uri_too_long` | A segment of the address is longer than the router takes | No | Shorten it |
| 415 | `unsupported_media_type` | A body that is not `application/json` on a route that takes JSON | No | Send JSON |
| 416 | `range_not_satisfiable` | `Range` of a streamed read is outside the content; `Content-Range` gives its size, and no use of the grant is spent | No | Ask for a range inside it |
| 422 | `provider_not_available` | The module of the library is not in `PROVIDERS` | No | Turn it on |
| 422 | `upload_too_large` | `size_bytes` over the limit of the provider (5 GiB for S3, 5000 MiB for Azure) or over `PROXY_UPLOAD_MAX_BYTES` for uploads through the service | No | Split the content, or use another module |
| 422 | `upload_body_not_raw` | An upload through the service sent as JSON | No | Send the content raw, with its media type |
| 422 | `source_url_invalid` | `source_url` is not a valid address, or carries a user or password | No | Fix the address |
| 422 | `source_url_not_https` | `source_url` is not HTTPS | No | Use HTTPS |
| 422 | `source_url_unresolvable` | The host of `source_url` does not resolve | Maybe | Check the host |
| 422 | `source_host_not_allowed` | The host is not in `SOURCE_URL_ALLOWED_HOSTS`, or resolves to a private address | No | Use an allowed public host |
| 422 | `secret_store_not_configured` | A credential `secret:<name>` and no `SECRETS_DIR` | No | Set `SECRETS_DIR` |
| 422 | `secret_not_found` | No file with that name in `SECRETS_DIR` | No | Create it |
| 422 | `library_not_found_at_provider` | Google Cloud Storage or Azure: the bucket or container does not exist, or the credentials cannot see it | No | Check the name and the rights |
| 422 | `credentials_invalid` | Google Cloud Storage: `service_account_json` is not a JSON key of a service account | No | Give the whole key |
| 422 | `bunny_account_not_configured` | A Bunny route under `/v1/providers` and no `BUNNY_ACCOUNT_KEY` | No | Set `BUNNY_ACCOUNT_KEY` |
| 422 | `bunny_name_rejected` | Bunny refused the name of a new video library or storage zone | No | Choose another name |
| 422 | `library_setting_missing` | A Bunny Stream library without `cdn_hostname`, asked to read | No | Set `cdn_hostname` in its `bunny_stream` block |
| 422 | `library_place_fixed` | A change of a library whose block names another bucket, container, zone, folder or video library | No | Register another library |
| 422 | `attachment_too_large` | An attachment over 5 MiB once decoded | No | Make it smaller |
| 422 | `attachment_kind_not_supported` | Bunny Stream and an attachment of a kind other than `caption` | No | Use `caption`, or another library |
| 429 | `rate_limited` | More than `RATE_LIMIT_PER_MINUTE` requests a minute from one identity, or failed authentications or requests without a credential from one address, or more than `WEBHOOK_RATE_LIMIT_PER_MINUTE` notices a minute from one address about one library | Yes | Wait `Retry-After` and try again |
| 500 | `internal_error` | An error the service did not expect; it is written to the log of the API | Maybe | Look at the log; report it |
| 501 | `not_supported` | The module of the library lacks the capability named in `detail` | No | Use another library, or another way |
| 502 | `provider_error` | The provider refused in a way trying again does not change, such as a 403 or a 400; `detail` names the operation | No | Look at `operations.provider_call`; check credentials and settings |
| 503 | `provider_unavailable` | The provider failed in a way that may pass (a timeout, a stalled transfer, a 429, a 5xx) after the service tried `PROVIDER_MAX_ATTEMPTS` times | Yes, after `Retry-After` | Try again; look at `operations.provider_call` if it lasts |

In a batch, a file the provider fails to delete is reported with `status: rejected` and its `code`, usually `provider_error`, and the call answers `200`. An attachment of a batch whose condition fails is reported with `status: precondition_failed`.

## Reason codes of the answers to orders

Answers to orders carry `failure` with `reason_code`, `message` (for people, never parsed) and `retryable` (whether the same order may succeed if sent again later).

### `read_grant_refused`

| `reason_code` | Retryable | Meaning | What to do |
|---|---|---|---|
| `file_not_found` | No | No such file | Check the `uuid` |
| `file_not_available` | No | The file failed or expired; its content will not be available. An order for a file whose content has not arrived, or that its provider prepares, is not refused: it waits | Upload the content again as a new file, or have the provider prepare it again and wait for `file_available` |
| `no_audio` | No | `rendition: audio` and no rendition of the file has audio | Ask for `original` |
| `rendition_not_found` | No | The file has no rendition with that key | Ask for `original`, or `audio` |
| `invalid_order` | No | The order does not follow its schema; `message` names the first problems | Fix the order |
| `retries_exhausted` | Yes | The job failed every attempt, for example because the provider did not answer | Send a new order later |

### `attachment_refused`

| `reason_code` | Retryable | Meaning | What to do |
|---|---|---|---|
| `manual_exists` | No | `replace: generated_only` and a person wrote the attachment | Leave it, or use `always` if you mean it |
| `exists` | No | `replace: never` and there is one | Nothing, or another `replace` |
| `superseded` | No | The attachment holds a write asked for after this order, by `fired_at`, through another order or the API | Nothing: a newer one is stored |
| `file_not_found` | No | No such file | Check the `uuid` |
| `invalid_attachment` | No | The attachment does not follow its schema (also base64 that is not base64, or text with a NUL character or broken UTF-16), is larger than 5 MiB, or the library cannot keep it, such as a kind other than `caption` in Bunny Stream; `message` says which | Fix the attachment |
| `invalid_order` | No | The order itself does not follow its schema | Fix the order |
| `retries_exhausted` | Yes | The job failed every attempt | Send a new order later |

## Reason code of the alerts

`notification_generated` carries `details.reason_code: retries_exhausted` when any background job ends `FAILED` after `WORKER_MAX_ATTEMPTS`, with `job_type` and `attempts`. The cause is in the `last_error` of the job, in `operations.process_queue`, and in the log of the worker.

| `job_type` | Usual cause |
|---|---|
| `UPLOAD_VERIFICATION` | The provider did not answer the checks, or a file stayed `processing` longer than `UPLOAD_VERIFICATION_MAX_HOURS` and an hour |
| `PROVIDER_NOTIFICATION` | The provider did not answer when the state of the file was read |
| `LIBRARY_SYNC`, `LIBRARY_SYNC_PAGE` | The provider did not answer a listing; the task ends `failed` |
| `BATCH_UPDATE`, `BATCH_DELETE` | The database or the provider failed during the batch; the task ends `failed` |
| `ISSUE_READ_GRANT`, `STORE_ATTACHMENT` | The provider did not answer; the order is answered with `retries_exhausted` |
| `RETENTION_CLEANUP` | The database failed while deleting |
