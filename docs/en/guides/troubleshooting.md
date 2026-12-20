---
title: Troubleshooting
summary: From a symptom to its cause and what to do, for the start of the processes, access, libraries, uploads, reads, attachments, synchronisations, provider notices and the messages on the bus.
order: 140
---

Each table goes from what you see to its cause and what to do. [Errors](page:reference/errors) lists every code; [Operations](page:guides/operations) shows where to look.

Three places answer most questions:

| Where | What it tells |
|---|---|
| The log of each process | Why a process did not start, why a job failed, why a message was refused |
| `GET /v1/operations/queue` | Whether background work moves |
| `operations.provider_call` | What each provider answered |

## Start-up

| Symptom | Cause | What to do |
|---|---|---|
| A process stops with `The <runtime> environment is not usable:` and a list | A variable is missing or has a wrong value | Fix every line listed; each names the variable |
| `PUBLIC_BASE_URL: …` in the API or the worker | It is required in both | Set it to the public address of the API |
| `set AUTH_KEYS_FILE, AUTH_JWT_ISSUER or both` | The API has no way to accept credentials | Set at least one |
| `AUTH_JWT_AUDIENCE is required with AUTH_JWT_ISSUER`, or the JWKS address or key file | An issuer without what it needs | Set the audience and `AUTH_JWT_JWKS_URL` or `AUTH_JWT_PUBLIC_KEY_FILE` |
| `SECRET_MASTER_KEY_FILE must hold 32 random bytes in base64` | The master key file is wrong | Write 32 random bytes in base64, such as `openssl rand -base64 32`; if credentials were written with another key, use that one |
| The API or worker stops reading `SECRET_MASTER_KEY_FILE` | The file does not exist or is not readable by the user of the container | Mount it, readable |
| `EVENT_… (<file>) could not be read` | A key file for messages is named but missing or broken | Fix the file or unset the variable |
| `EVENT_SIGNATURE_CHECK needs EVENT_TRUSTED_KEYS_FILE` | A check without trusted keys | Set the file, or the check to `off` |
| `PROVIDERS: …` | A name that is not a module of this version | Use `local`, `s3`, `gcs`, `azure-blob`, `webdav`, `bunny-stream`, `bunny-storage` |
| `EXTENSION_MODULES: there is no extension called <name>` | An extension listed but not in the image | Remove it from the list, or build the image with it |
| `Database unreachable, retrying…` five times, then exit | PostgreSQL does not answer at that address | Check `DATABASE_URL` or the `DB_*` variables, and the network |
| The API answers `500` on every route that reads tables | The migration did not run | Run the migration image of the same version |
| The migration logs `pg_trgm could not be created` | The database user may not create the extension `pg_trgm` | Nothing fails: the search by name then matches the start of a name. To search any part of a name, have an administrator run `CREATE EXTENSION pg_trgm WITH SCHEMA file_manager;` and `CREATE INDEX file_name_idx ON file_manager.file USING GIN (name file_manager.gin_trgm_ops);`; the service uses the index within ten minutes, without a restart |

## Access

| Symptom | Cause | What to do |
|---|---|---|
| Every key answers `401 unauthorized`, and the API log says `The keys file could not be read; the previous keys stay` | The keys file is not valid JSON, or an entry lacks a field or has one not allowed | Fix the file; every entry needs `id`, `hash`, `scopes` and `libraries` |
| One key answers `401` | It is mistyped, unknown, expired or disabled, or the file was not read yet | Check the entry; wait `AUTH_KEYS_RELOAD_SECONDS` after a change |
| A token answers `401` | Wrong issuer or audience, expired, signed with an algorithm not in `AUTH_JWT_ALGORITHMS`, or without `sub` or `exp` | Compare the token with the settings |
| `403 insufficient_scope` | The credential lacks the scope named in `detail` | Give it the scope |
| `404` on a library that exists | The credential may not see it | Add the library to `libraries` as `<provider>/<external id>`, or use `"*"` |
| A token sees no library | It has no claim of libraries | Have the issuer add `libraries`, or set `AUTH_JWT_LIBRARIES_CLAIM` to the claim it uses |
| `429 rate_limited` | More than `RATE_LIMIT_PER_MINUTE` requests a minute from one identity, or failed authentications or requests without a credential from one address | Slow down, or raise the limit |
| Every client is limited together | The API is behind a proxy and counts the proxy's address | Set `TRUST_PROXY=true`, only behind a proxy you control |

## Libraries

| Symptom | Cause | What to do |
|---|---|---|
| `422 provider_not_available` | The module is not in `PROVIDERS` | Turn it on, restart the API and the worker |
| `400 … <block>.<name>`, such as `s3.region` | A setting of the block of the provider is unknown or of the wrong type | See [Providers](page:reference/providers) |
| `502 provider_error` when setting credentials | The provider refused them or did not answer | Check the values, the region or endpoint, and the network from the service to the provider |
| `422 secret_not_found` or `secret_store_not_configured` | A reference to a secret that is not mounted | Mount the file in `SECRETS_DIR` of the API and the worker |
| Every call to one library answers `500` after the master key changed | Credentials written with the old key can no longer be decrypted | Put the old key back, or set the credentials of each library again |
| A local library works in the API but the worker does not find its files | The API and the worker do not share `LOCAL_STORAGE_ROOT` | Mount the same volume in both |

## Uploads

| Symptom | Cause | What to do |
|---|---|---|
| The signed `PUT` answers `403` at the store | The grant expired, or a header differs from `upload.headers` | Send every header of the grant before `expires_at` |
| `PUT /v1/uploads/{token}` answers `404` | The token was used, mistyped, or the grant expired | Create the file again |
| `422 upload_body_not_raw` | The content was sent as JSON | Send it raw with its own media type |
| `413 payload_too_large` | More than `PROXY_UPLOAD_MAX_BYTES`, or a proxy in front limits bodies | Raise the limit, in the service and in the proxy |
| `409 file_already_available` | The content of that file already arrived | Nothing; create another file for new content |
| `422 upload_too_large` at creation | `size_bytes` over 5 GiB for S3, 5000 MiB for Azure, or `PROXY_UPLOAD_MAX_BYTES` | Split the content, or use another module |
| `422 source_host_not_allowed`, `source_url_not_https`, `source_url_unresolvable` | `source_url` fails the checks | Use a public HTTPS address, in `SOURCE_URL_ALLOWED_HOSTS` when it is set |
| The file stays `pending_upload` after a direct upload | The worker does not run; or the content did not arrive | Check the worker and the queue; `POST /v1/files/{uuid}/refresh` |
| A Bunny Stream file stays `processing` for long | Bunny is still encoding | Wait; a video Bunny gives up on becomes `failed` with `file_failed`, and `available` once it is encoded again at Bunny |
| A file becomes `expired` | Its content did not arrive within `UPLOAD_VERIFICATION_MAX_HOURS` | Create it again and upload in time |

## Reads

| Symptom | Cause | What to do |
|---|---|---|
| `409 file_not_available` when creating a grant | The file is not `available` | Wait for `file_available`; one that is `failed` with `provider_processing_failed` will be once its provider prepares it again; one with `upload_rejected`, or `expired`, never will |
| `410 grant_gone` | The grant was revoked, expired, ran out of uses or its file is gone; `reason` says which | Ask for a new grant |
| `503 provider_unavailable` reading a grant | The provider failed for a moment, or stalled | Try again after `Retry-After` |
| The subscriber does not start: `EVENT_SIGNATURE_CHECK is off in a deployed environment` | A production deployment with signature checks off | Set `EVENT_SIGNATURE_CHECK` and `EVENT_TRUSTED_KEYS_FILE`, or `EVENT_SIGNATURE_CHECK_OFF_ACCEPTED=true` |
| `404` when creating a grant | The rendition does not exist; `audio` exists only in the order `issue_read_grant` | List the renditions with `include=renditions` |
| `404` on a grant that worked | Its file was deleted, or retention deleted the grant | Ask for a new one, if the file exists |
| `422 library_setting_missing` | A Bunny Stream library without `cdn_hostname` | Set it |
| The redirect address answers `403` at Bunny | The pull zone requires token authentication and the library has no `token_key`, or a different one | Set the `token_key` of the zone |
| Reads of Bunny Storage go through the service | `pull_zone_url` or `token_key` is missing | Set both to redirect to the pull zone |
| A player stops after a few minutes | The signed address expired after `READ_URL_SECONDS` and the grant has no uses left | Give more uses, or none |
| The grant address points to `localhost` | `PUBLIC_BASE_URL` is a local address | Set it to the public address |

## Attachments

| Symptom | Cause | What to do |
|---|---|---|
| `412 precondition_failed` | The attachment exists (`If-None-Match: *`) or changed (`If-Match`) | Read it again and decide |
| `422 attachment_kind_not_supported` | Bunny Stream keeps only captions | Use `caption`, or another library |
| `422 attachment_too_large` | More than 5 MiB once decoded | Make it smaller |
| The content comes back instead of the sheet | The request did not ask for `application/json`; curl sends `*/*` | Send `Accept: application/json` |
| No `ETag` on a caption of Bunny Stream | It was adopted by a synchronisation; its fingerprint is unknown | Write it again to get one |

## Synchronisations

| Symptom | Cause | What to do |
|---|---|---|
| The task stays `queued` | No worker runs, or another synchronisation starts first | Check the worker |
| The task ends `failed` | A page failed every attempt | Look at the log of provider calls; ask again |
| Deleted files are not adopted | Their deletion marks are still kept | Wait `RETENTION_DELETED_RECORD_DAYS`, or upload them through the service |

## Provider notices

| Symptom | Cause | What to do |
|---|---|---|
| Notices answer `401 invalid_signature` | No `webhook_secret`, a different one at Bunny, another header, or a body changed by a proxy | See [Receive provider notices](page:guides/receive-provider-notices) |
| Notices answer `404` | The address does not end in the id of a registered Bunny Stream video library | Use `/v1/providers/bunny-stream/webhooks/<library id>`, or set it again with `PUT /v1/providers/bunny-stream/video-libraries/{id}/webhook` |
| Notices arrive but nothing changes | The video is not a file the service knows, or the file was deleted | A synchronisation adopts unknown videos |

## Messages

| Symptom | Cause | What to do |
|---|---|---|
| No event arrives | `EVENTS_ENABLED=false`, the publisher does not run, or your queue is bound to other keys | Set `EVENTS_ENABLED=true` in the API, worker and subscriber; start the publisher; bind the exact keys, such as `file-manager.file_available` |
| Events wait in `resilientmq.outbox_events` | The publisher cannot reach RabbitMQ | Check `RABBITMQ_URL`, the user and its permissions |
| An order gets no answer | The subscriber does not run; it was ignored or rejected (see its log); or `EVENTS_ENABLED=false` | Start the subscriber; fix the order; turn events on |
| `Ignored the order … : <problem>` | The order does not follow its schema | Fix the field named |
| `Rejected the message … it is not signed` | `EVENT_SIGNATURE_CHECK=require` and the order is unsigned | Sign it, or check with `verify` while requesters start signing |
| `… signed by an unknown key (<fingerprint>)` | The key of the requester is not in `EVENT_TRUSTED_KEYS_FILE` | Add its entry and restart the subscriber |
| `… <name> may not sign <type>` | The `types` of the key do not include the order | Add the type to its entry |
| `… its signature by <name> does not hold` | The body or properties changed after signing, or a wrong key | Sign the canonical form of `message_id`, `payload` and `type` |
| `… a sealed field could not be opened` | Sealed with a key this service does not hold | Give the requester the current public key of `file-manager` |
| `grant.url` arrives in clear | `EVENT_RECIPIENT_KEYS_FILE` of the worker has no entry for the `requester` | Add the requester's public key, with its namespace, and restart the worker |
| A requester cannot open `grant.url` | The entry holds an old or wrong key | Replace it with the requester's current public key |
| Orders in `ORDER_DEAD_LETTER_QUEUE` (`file-manager.orders.dead` by default) | The database did not answer while they were stored | Fix the database, then move them back |
| An order answered `retries_exhausted` | Its job failed every attempt, usually a provider down | Fix the cause and send a new order |
| `The event <type> takes <n> bytes, over EVENT_MAX_BYTES` | An event larger than the limit, such as a file with very large metadata | Raise `EVENT_MAX_BYTES`, or keep metadata small |
