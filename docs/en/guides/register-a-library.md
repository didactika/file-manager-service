---
title: Register a library
summary: How to register a bucket, container, zone, folder or video library as a library of the service, set and rotate its credentials as values or references to mounted secrets, change it and remove it.
order: 20
---

A library must exist at its provider before it is registered: create the bucket, container, storage zone, folder or video library there first. This guide registers it in the service and gives it its credentials. The calls need a credential with `libraries:admin` that sees the library (its name in `libraries`, or `"*"`).

```bash
export FM=https://files.example.org
export AUTH="authorization: Bearer fmk_admin.…"
```

## 1. Find the module

```bash
curl -H "$AUTH" $FM/v1/providers
```

The answer lists the modules turned on in this deployment, with their capabilities and the credentials a library asks for. A module missing from the list is not in `PROVIDERS`: add it there and restart the API and the worker. [Providers](page:reference/providers) gives the settings each module accepts.

## 2. Register the library

```bash
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/libraries -d '{
  "provider": "s3", "external_id": "media-example",
  "name": "Course videos",
  "settings": { "region": "eu-west-1", "prefix": "videos" }
}'
```

| Field | Meaning |
|---|---|
| `provider` | The module |
| `external_id` | The identifier at the provider: here, the bucket. No spaces or slashes, at most 255 characters |
| `name` | A name for people, at most 255 characters |
| `settings` | The settings of the module. Optional; each module has defaults |

The answer is `201` with the library, without credentials yet, and `library_registered` is published. From now on the library is `s3:media-example`.

Only a library of the local module, which has no credentials, is checked at this point: its directory is created. The others are checked when their credentials are set.

Settings for the other modules, with invented values:

| Module | `external_id` | `settings` |
|---|---|---|
| `local` | `media` | `{}` or `{ "prefix": "videos" }` |
| `s3`, with a compatible store | `media-example` | `{ "endpoint": "https://s3.example.org", "region": "us-east-1", "force_path_style": true }` |
| `gcs` | `media-example` | `{ "project_id": "example-project", "prefix": "videos" }` |
| `azure-blob` | `media` | `{ "prefix": "videos" }` |
| `webdav` | `media` | `{ "base_url": "https://dav.example.org/remote.php/dav/files/media-user" }` |
| `bunny-storage` | `media-example` | `{ "storage_endpoint": "https://storage.example.org", "pull_zone_url": "https://media-example.b-cdn.example.org" }` |
| `bunny-stream` | `100001` | `{ "cdn_hostname": "vz-example-100.b-cdn.example.org", "collection_id": "5f1c2e3a-7b8d-4e9f-a0b1-c2d3e4f5a6b7" }` |

An unknown setting, or a value of the wrong type, answers `400 invalid_request` and `detail` names it, such as `settings.region: …`.

## 3. Set the credentials

```bash
curl -H "$AUTH" -H "content-type: application/json" -X PUT $FM/v1/libraries/s3:media-example/credentials -d '{
  "credentials": { "access_key_id": "AKIAEXAMPLE0000001", "secret_access_key": "secret:s3-media-example" }
}'
```

```json
{
  "fields": [
    { "name": "access_key_id", "source": "value", "set_at": "2026-12-11T08:00:30.000Z", "last4": "0001" },
    { "name": "secret_access_key", "source": "reference", "set_at": "2026-12-11T08:00:30.000Z", "last4": null }
  ]
}
```

Each credential is one of two forms:

| Form | Example | What the service does |
|---|---|---|
| The value itself | `"AKIAEXAMPLE0000001"` | Encrypts it with the master key and keeps it. `last4` shows its last four characters when it has at least 12 |
| A reference | `"secret:s3-media-example"` | Keeps only the name, and reads the file `s3-media-example` of `SECRETS_DIR` each time it is used |

To use references, put each secret in its own file of `SECRETS_DIR` first. With the Docker Compose installation:

```bash
printf '%s' 'example-secret-access-key' > etc/compose/secrets/providers/s3-media-example
```

Before keeping anything, the service opens the library at the provider with the new credentials: a `HEAD` of the bucket for S3, a check that the bucket or container exists for Google Cloud Storage and Azure, a listing for Bunny Storage, WebDAV and Bunny Stream. If that call fails, nothing is kept and the answer says why.

The credentials of each module:

| Module | Required | Optional |
|---|---|---|
| `local` | None | None |
| `s3` | `access_key_id`, `secret_access_key` | `session_token` |
| `gcs` | `service_account_json`: the whole JSON key of a service account | None |
| `azure-blob` | `account_name`, `account_key` | None |
| `webdav` | `username`, `password` | None |
| `bunny-storage` | `password`: the password of the storage zone | `token_key`: the token authentication key of its pull zone, to sign reads |
| `bunny-stream` | `api_key`: the API key of the video library | `token_key`: the token authentication key of the delivery network, to sign reads; `webhook_secret`: to check notices |

A Bunny Stream library, with every credential by reference:

```bash
curl -H "$AUTH" -H "content-type: application/json" -X PUT $FM/v1/libraries/bunny-stream:100001/credentials -d '{
  "credentials": {
    "api_key": "secret:bunny-stream-100001",
    "token_key": "secret:bunny-stream-100001-token",
    "webhook_secret": "secret:bunny-stream-100001-webhook"
  }
}'
```

## 4. Check

```bash
curl -H "$AUTH" $FM/v1/libraries/s3:media-example
```

The library shows its settings, capabilities and the state of its credentials. [Upload a file](page:guides/upload-a-file) stores a first file in it. If the bucket already holds files, [Synchronise a library](page:guides/synchronise-a-library) adopts them.

## Bunny: create or find libraries with the account key

With `BUNNY_ACCOUNT_KEY` set, Bunny libraries need no keys copied by hand:

```bash
# The video libraries of the account, and which are registered here
curl -H "$AUTH" $FM/v1/bunny/video-libraries

# Register one that exists, with its name and its own key
curl -H "$AUTH" -X POST $FM/v1/bunny/video-libraries/100002/registration

# Create a new video library at Bunny and register it
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/bunny/video-libraries -d '{"name": "Example courses"}'

# Create a storage zone at Bunny and register it
curl -H "$AUTH" -H "content-type: application/json" -X POST $FM/v1/bunny/storage-zones -d '{"name": "example-documents", "region": "DE"}'
```

Each answer is the library, already with its credentials. `cdn_hostname` comes from the pull zone of the video library; give `settings.cdn_hostname` to serve it from your own host. The account key is used only by these routes.

## Rotate credentials

Write the credentials again with `PUT …/credentials`. Only the names given are replaced; the others stay. The new values are checked against the provider before they are kept, so a wrong one never replaces a working one.

With references, rotating can be done at the platform alone: change the file in `SECRETS_DIR` and the next call reads the new value. Nothing is checked in advance in that case.

A credential cannot be removed through the API; it can only be replaced.

## Change a library

```bash
curl -H "$AUTH" -H "content-type: application/json" -X PATCH $FM/v1/libraries/s3:media-example -d '{
  "name": "Course videos 2026"
}'
```

`name` and `settings` may be changed; `settings` replaces the settings whole and is checked against the module. A new name publishes `library_updated`; new settings publish nothing. Changing `prefix` does not move files already stored: their keys stay as they were.

## Remove a library

```bash
curl -H "$AUTH" -X DELETE $FM/v1/libraries/s3:media-example
```

The answer is `204`. The library, its credentials and the records of its files, folders, attachments, uploads and grants are removed from the service, and `library_removed` is published; no `file_deleted` is published for its files. The content at the provider is not touched: registering the library again and synchronising it adopts its files, with new `uuid`s.

## What can go wrong

| Answer | Cause | What to do |
|---|---|---|
| `400 invalid_request` with `settings.…` | A setting is unknown or of the wrong type | Use the settings of [Providers](page:reference/providers) |
| `400 invalid_request` with `unknown credentials` or `missing credentials` | A credential name the module does not have, or a required one never set | Use the names of the table above |
| `404 not_found` | The library is not registered, or the credential may not see it | Check the name and the `libraries` of the credential |
| `409 library_exists` | It is already registered | Change it with `PATCH` instead |
| `422 provider_not_available` | The module is not in `PROVIDERS` | Turn it on |
| `422 secret_store_not_configured` | A reference was given and `SECRETS_DIR` is not set | Set `SECRETS_DIR` in the API and the worker |
| `422 secret_not_found` | No file with that name in `SECRETS_DIR` | Create it, readable by the processes |
| `422 library_not_found_at_provider` | Google Cloud Storage or Azure: the bucket or container does not exist, or the credentials cannot see it | Check the name and the rights of the account |
| `422 credentials_invalid` | Google Cloud Storage: `service_account_json` is not the JSON key of a service account | Give the whole JSON key |
| `422 bunny_account_not_configured` | A route under `/v1/bunny` and no `BUNNY_ACCOUNT_KEY` | Set it in the API |
| `422 bunny_name_rejected` | Bunny refused the name of a new video library or storage zone; it may be taken | Choose another name |
| `502 provider_error` | The provider refused or did not answer the check | Check the credentials and the address; the log of provider calls has the status |
