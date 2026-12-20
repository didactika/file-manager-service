# file-manager-service

One API to create, organise, read, share and delete files at any storage provider,
without the bytes going through the server.

A client asks the service for a file and gets a permission to upload its content
straight to the provider. Other systems get read grants: addresses of the service
that expire, can be revoked and redirect to an address the provider signed for a few
minutes. Credentials of the providers never leave the service, and every change is
published as a fact on a message broker.

| What | How |
|---|---|
| Providers | Local disk, S3 and compatibles (Amazon, MinIO, Cloudflare R2, Wasabi, SeaweedFS…), Google Cloud Storage, Azure Blob Storage, WebDAV, Bunny Storage and Bunny Stream. One module each, over a common core |
| Content | Uploaded straight to the provider with a signed grant (TUS for Bunny Stream, signed `PUT` for the object stores), or streamed through the service, never stored, when the provider cannot sign or the client sends a form (`POST /v1/libraries/{provider}/{external_id}/files/upload`) |
| Access | Service keys kept as Argon2id fingerprints, or JWTs of an issuer you trust; scopes per action and per library; limits per identity; every refusal audited |
| Secrets | Provider credentials encrypted with an external master key, or read from a mounted secret directory; written through the API, never returned |
| Facts | `file_created`, `file_available`, `attachment_stored`… written to an outbox in the same transaction as the change and published to RabbitMQ |
| Background work | Provider notices, upload checks, synchronisation on demand, large batches and retention, on a PostgreSQL queue that survives restarts |

Version **1.0.0**. Licence: [Apache-2.0](LICENSE).

## Contents

- [How it works](#how-it-works)
- [Quick start with Docker Compose](#quick-start-with-docker-compose)
- [Kubernetes](#kubernetes)
- [Configuration](#configuration)
- [Access: keys and tokens](#access-keys-and-tokens)
- [Providers](#providers)
- [Events](#events)
- [Orders](#orders)
- [Development](#development)
- [Documentation](#documentation)

## How it works

```text
client ──(1) POST /v1/libraries/{provider}/{external_id}/files ──► file manager ──► provider: reserve
client ◄─(2) file + upload grant (signed, expires) ─ file manager
client ══(3) content ═════════════════════════════► provider
                                file manager ◄─(4) signed notice, or its own check
                                file manager ──(5) file_available ──► broker
other system ──(6) GET /v1/content/{token} ──► file manager ──302──► provider
```

The service keeps a record of each file (its `uuid`, name, folder, metadata and state) so that listing, filtering and access rules are the same for every provider.
Files created outside the service are adopted by a synchronisation, asked for when
needed and never run on its own. A synchronisation removes only files whose content had
arrived and that the provider no longer has; a file still arriving (`pending`) is kept.

Lists answer HAL pages as @didactika/prisma-autoread does (`data`, `pagination`,
`_links`; `page` and `limit`). `GET /v1/libraries/{provider}/{external_id}/files` also pages by
`cursor` and filters by `folder`,
`status` (`pending` or `available`), `media_type` (`video/*` is accepted), `language`
(the file has that tag), `q` (the name contains it, whatever the case) and
`updated_since`. Folders filter by `parent` (only those directly inside it) and the
attachments of a file by `kind`. A parameter the contract does
not have answers `400`.

It runs as four processes of the same image:

| Process | Entry point | What it does |
|---|---|---|
| `api` | `dist/main.api.js` | The HTTP API v1. Stateless; run as many as you need |
| `worker` | `dist/main.worker.js` | Notices, upload checks, synchronisations, batches, retention. Several can run together |
| `publisher` | `dist/main.publisher.js` | Sends the facts of the outbox to RabbitMQ. Not needed with `EVENTS_ENABLED=false` |
| `subscriber` | `dist/main.subscriber.js` | Takes the [orders](#orders) from RabbitMQ and queues one job per order for the worker. Not needed when no service sends orders |

Plus a migration image (`<version>-migrate`) that applies the database migrations.

## Quick start with Docker Compose

```bash
cd etc/compose
cp file-manager.env.example file-manager.env
mkdir -p secrets/providers
openssl rand -base64 32 > secrets/master.key
docker compose run --rm --no-deps --entrypoint node api dist/main.keys.js \
  --id admin --scopes files:read,files:write,files:delete,attachments:write,grants:create,libraries:admin,operations:read
# paste the printed entry into secrets/keys.json as {"keys": [ ... ]} and keep the key
POSTGRES_PASSWORD=change-me docker compose up -d
```

Then, with the key printed above:

```bash
curl -H "authorization: Bearer fmk_admin.…" -H "content-type: application/json" \
  -d '{"name":"Media","local":{"directory":"media"}}' http://localhost:3000/v1/libraries/local
```

To publish facts and take orders, start RabbitMQ, the publisher and the subscriber with
the `events` profile and turn the outbox on with `EVENTS_ENABLED` (the compose file sets
it to `false` unless you give it):

```bash
EVENTS_ENABLED=true POSTGRES_PASSWORD=change-me docker compose --profile events up -d
```

## Kubernetes

`etc/kubernetes/base` holds the deployments of the four processes, the migration job,
the service, a pod disruption budget and a network policy, all with a read-only root
file system, no capabilities and a non-root user. `etc/kubernetes/overlays/example`
shows an overlay: namespace, public address, providers and the two secrets the base
expects (`file-manager-env` with `DATABASE_URL` and `RABBITMQ_URL`, `file-manager-files`
with `keys.json` and `master.key`).

```bash
kubectl apply -k etc/kubernetes/overlays/example
```

Run the migration job before rolling out a new version.

## Configuration

Every variable is validated at start-up, per process: a process fails at once, listing
every problem, and never asks for what it does not use. `.env.example` lists them all
with their defaults.

| Variable | Default | What |
|---|---|---|
| `DATABASE_URL` | | PostgreSQL. Or `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USERNAME`, `DB_PASSWORD` |
| `DB_CONNECTION_LIMIT` | `10` | Connections of the pool of each process |
| `DB_POOL_TIMEOUT` | `20` | Seconds a query waits for a free connection of the pool; `0` waits without limit |
| `DB_TRANSACTION_MAX_WAIT_MS`, `DB_TRANSACTION_TIMEOUT_MS` | `30000`, `300000` | How long a transaction waits for a connection, and how long it may run |
| `PUBLIC_BASE_URL` | | Address clients reach the service at; grants and upload addresses use it |
| `APP_PORT` | `3000` | Port of the API |
| `CORS_ORIGINS` | none | Browser origins allowed, comma-separated |
| `RATE_LIMIT_PER_MINUTE` | `600` | Requests per identity; failed authentications and routes without a credential per address |
| `WEBHOOK_RATE_LIMIT_PER_MINUTE` | `60` | Notices one address may send about one library a minute |
| `GRANT_STREAM_CHECK_SECONDS` | `30` | How often a streamed read checks its grant again |
| `TRUST_PROXY` | `false` | Read the client address from `X-Forwarded-For` |
| `AUTH_KEYS_FILE` | | File of service keys; read again when it changes |
| `AUTH_JWT_ISSUER`, `AUTH_JWT_AUDIENCE` | | Trusted issuer of tokens and the audience they must name |
| `AUTH_JWT_JWKS_URL` or `AUTH_JWT_PUBLIC_KEY_FILE` | | Where the issuer's public keys are |
| `AUTH_JWT_ALGORITHMS` | `RS256,PS256,ES256,EdDSA` | Accepted signatures; shared secrets are never accepted |
| `SECRET_MASTER_KEY_FILE` | | 32 random bytes in base64 that encrypt provider credentials |
| `SECRETS_DIR` | | Directory of mounted secrets, for credentials given as `secret:<name>` |
| `PROVIDERS` | all | Provider modules turned on |
| `PROVIDER_MAX_CONCURRENCY` | `8` | Calls at once per provider |
| `PROVIDER_TIMEOUT_MS`, `PROVIDER_IDLE_TIMEOUT_MS` | `30000`, `120000` | Longest call about something; longest time a transfer of content may move no byte |
| `UPLOAD_VERIFICATION_MAX_HOURS` | `48` | How long the content of a new file is waited for before the file expires |
| `RENDITIONS_CACHE_SECONDS`, `LIBRARY_CACHE_SECONDS` | `300`, `30` | How long renditions told by a provider, and an open library, are kept |
| `UPLOAD_GRANT_SECONDS` | `3600` | Life of an upload grant |
| `READ_GRANT_MAX_SECONDS` | `86400` | Longest life of a read grant |
| `READ_URL_SECONDS` | `300` | Life of the provider address a read grant redirects to |
| `PROXY_UPLOAD_MAX_BYTES` | 5 GiB | Largest content streamed through the service |
| `SOURCE_URL_ALLOWED_HOSTS` | any public host | Hosts a provider may copy content from |
| `BUNNY_ACCOUNT_KEY` | | Key of a Bunny account, only for the Bunny routes under `/v1/providers` |
| `BUNNY_ACCOUNT_API_URL` | `https://api.bunny.net` | Account API of Bunny |
| `EVENTS_ENABLED` | `true` | Write facts to the outbox |
| `EVENT_NAMESPACE` | `file-manager` | Prefix of the routing keys |
| `EVENT_MAX_BYTES` | 1 MiB | Largest event written |
| `RABBITMQ_URL`, `EVENT_EXCHANGE` | `events` | Broker and topic exchange of the publisher and the subscriber |
| `EVENT_SIGNING_KEY_FILE` | none | Ed25519 key that signs every message written; `node dist/main.keys.js --event-keys --namespace file-manager` creates the keys |
| `EVENT_SIGNATURE_CHECK`, `EVENT_TRUSTED_KEYS_FILE` | `off` | Whether the subscriber checks the signature of the orders (`off`, `verify`, `require`) and the keys it trusts. A deployed subscriber does not start with `off` unless `EVENT_SIGNATURE_CHECK_OFF_ACCEPTED=true` |
| `EVENT_ENCRYPTION_KEY_FILE`, `EVENT_ENCRYPTION_CHECK` | `off` | X25519 keys that open fields sealed for the service, and whether a field expected sealed may come in clear |
| `EVENT_RECIPIENT_KEYS_FILE` | none | X25519 keys of other services, by namespace: the address of `read_grant_issued` is sealed for its requester |
| `ORDER_QUEUE` | `file-manager.orders` | Queue of the subscriber |
| `ORDER_RETRY_QUEUE` | `<ORDER_QUEUE>.retry` | Queue where an order waits before it is tried again |
| `ORDER_DEAD_LETTER_QUEUE` | `<ORDER_QUEUE>.dead` | Queue of the orders that ran out of attempts; it can be shared with other services |
| `ORDER_PREFETCH`, `ORDER_MAX_ATTEMPTS`, `ORDER_RETRY_DELAY_MS` | `16`, `5`, `10000` | Orders held at once, and how an order that could not be stored is retried |
| `WORKER_CONCURRENCY` | `8` | Jobs at once per worker |
| `JOB_MAX_RUNTIME_MS` | `900000` | Longest run of one job; past it the run is a failed attempt and its provider calls are aborted |
| `LIBRARY_SYNC_MAX_DELETE_PERCENT`, `LIBRARY_SYNC_MAX_CONFIRMATIONS` | `20`, `1000` | Share of a library a synchronisation may remove, and how many removals it confirms with the provider |
| `ORDER_REQUESTER_LIBRARIES` | empty: every library | Libraries the orders of each requester reach, `<requester>=<library>\|<library>,…` |
| `ORDER_PENDING_RETRY_MS`, `OUTBOX_ANSWER_ALERT_ATTEMPTS` | `30000`, `10` | How often an order for a file still arriving looks again; returns of an answer before it raises a notice |
| `RETENTION_*` | | Days each kind of record is kept: finished and failed jobs, provider calls, audit lines, messages (`RETENTION_MESSAGE_DAYS`: published ones and received ones already handled), metrics, marks of deleted files, tasks and grants |
| `EXTENSION_MODULES` | none | Extra API modules under `src/modules/extensions/<name>` |

## Access: keys and tokens

Every route needs `Authorization: Bearer <credential>` except the health routes, the
read grants (`GET /v1/content/{token}`), the uploads through the service
(`PUT /v1/uploads/{token}`) and the signed notices of providers.

A **service key** is created with `node dist/main.keys.js --id <id> --scopes <scopes>
[--libraries <provider/external_id,…>] [--expires <date>]`. It prints the key once and
the entry for `AUTH_KEYS_FILE`, which holds only its Argon2id fingerprint. Editing the
file adds, rotates or revokes keys without a restart.

A **token** is a JWT of the issuer you configure, with the scopes in `scope` (a string
separated by spaces, or a list) and the libraries in `libraries`: `"*"`, or a list of `<provider>/<external id>` (one library)
and `<provider>` (every library of that provider).

| Scope | Allows |
|---|---|
| `files:read` | Read libraries, files, folders, attachments and tasks |
| `files:write` | Create and change files and folders; refresh a file |
| `files:delete` | Delete files and folders |
| `attachments:write` | Store and delete attachments |
| `grants:create` | Create and revoke read grants |
| `libraries:admin` | Register, change and remove libraries, set credentials, synchronise |
| `operations:read` | Queue and metrics |

A library an identity may not see answers `404`, as if it did not exist.

## Providers

A library is named by its provider and by what identifies it there, its `external_id`: the
bucket, the container, the id of the video library. Routes use the two as segments
(`/v1/libraries/{provider}/{external_id}`), events carry them (`library: { provider,
external_id }`) and the library lists of keys and tokens write them `<provider>/<external id>`.
`GET /v1/libraries` lists the libraries of every provider, `GET /v1/libraries/{provider}` those
of one, and `POST /v1/libraries/{provider}` registers one. What every provider shares has one
name for all of them; what is the provider's own travels in a block named after the provider,
in the provider's words:

```json
{ "provider": "bunny-stream", "external_id": "100001", "name": "Course videos",
  "bunny_stream": { "library_id": "100001", "cdn_hostname": "vz-example.b-cdn.example.org" } }
```

| Provider | Block | Where the library is | Credentials | Other settings of the block |
|---|---|---|---|---|
| `local` | `local` | `directory`, under `LOCAL_STORAGE_ROOT` | none | `prefix` |
| `s3` | `s3` | `bucket` | `access_key_id`, `secret_access_key`, `session_token`? | `region`, `endpoint`, `force_path_style`, `prefix` |
| `gcs` | `gcs` | `bucket` | `service_account_json` | `project_id`, `api_endpoint`, `prefix` |
| `azure-blob` | `azure_blob` | `container` | `account_name`, `account_key` | `endpoint`, `prefix` |
| `webdav` | `webdav` | `base_path`, a folder under `base_url` | `username`, `password` | `base_url`, `prefix` |
| `bunny-storage` | `bunny_storage` | `storage_zone` | `password`, `token_key`? | `storage_endpoint`, `pull_zone_url`, `prefix` |
| `bunny-stream` | `bunny_stream` | `library_id` | `api_key`, `token_key`?, `webhook_secret`? | `cdn_hostname`, `collection_id`, `webhook_signature_header` |

A file carries the same block with where it is at the provider: `bunny_stream.video_id`,
`s3.key`, `gcs.object`, `azure_blob.blob`, `path` for the others.

What only makes sense for one provider hangs from `/v1/providers/{provider}/…`. With
`BUNNY_ACCOUNT_KEY` set, `/v1/providers/bunny-stream/video-libraries` and
`/v1/providers/bunny-storage/storage-zones` create video libraries and storage zones in
that Bunny account, or find the video libraries it already has, and register them with their
own credentials.

`GET /v1/providers` lists the modules of a deployment, and `GET /v1/providers/{provider}`
describes one: what it can do, the name of its block, its credentials and the JSON Schema of
what a library of it is registered with. An operation a provider cannot do answers `501`.
Adding a provider is adding a class that extends `ObjectStoreProvider` (a store of objects
under keys) or `StorageProvider` and declares its own words (`terms`: the name of its block
and what it calls a library and a file), listing it in
`src/modules/providers/providers.module.ts`, and running it through the common suite in
`tests/support/provider-harness.ts`.

## Events

Facts are published on the topic exchange `EVENT_EXCHANGE` with the routing key
`<EVENT_NAMESPACE>.<name>`. The envelope is `uuid` and `fired_at`; the rest are the
objects of the fact. No event carries content, credentials or a provider address.
`docs/api/asyncapi.yaml` describes them all.

| Event | When |
|---|---|
| `library_registered`, `library_updated`, `library_removed` | A library changes |
| `file_created` | A file exists; its content has not arrived |
| `file_available` | Its content is at the provider and can be read |
| `file_updated` | Its name, folder or metadata changed (only what changed) |
| `file_deleted` | It was deleted |
| `attachment_stored`, `attachment_removed` | An attachment changed |
| `library_synchronised` | A synchronisation finished |
| `notification_generated` | A background job ended in FAILED |
| `read_grant_issued`, `read_grant_refused`, `attachment_refused` | The answers to the [orders](#orders) |

## Orders

A service can read a file and store an attachment through the bus alone, without the
API. It sends an order on `EVENT_EXCHANGE` with the routing key `<EVENT_NAMESPACE>.<name>`
of file manager; the `subscriber` validates it, stores it through the inbox (a repeated
delivery does nothing twice) and queues one job per order message; the `worker` runs it
and publishes the answer.

| Order | Answer |
|---|---|
| `issue_read_grant`: a read grant of a file, for `original`, a rendition or `audio` (the lightest rendition with audio that can be read now) | `read_grant_issued`, with the address sealed for the requester when `EVENT_RECIPIENT_KEYS_FILE` has its key; or `read_grant_refused` (`file_not_found`, `file_not_available`, `no_audio`, `rendition_not_found`) |
| `store_attachment`: an attachment, with `replace` `always`, `generated_only` or `never` | `attachment_stored` with `request` and `requester`; or `attachment_refused` (`manual_exists`, `exists`, `superseded` when a newer write by `fired_at` is stored, `file_not_found`, `invalid_attachment`) |
| `read_attachment`: the content of an attachment, by its key or its language | `attachment_read` with the content; or `attachment_read_refused` (`attachment_not_found`, `attachment_too_large`, `attachment_not_text`, `file_not_found`) |
| `revoke_read_grant`: one grant or up to 100 the requester was issued | `read_grant_revoked` with when each was first revoked and `not_found`; or `read_grant_revocation_refused` (`grant_not_found`) |

Every order carries `request` (`uuid` chosen by the requester and an optional
`reference`) and `requester` (its `EVENT_NAMESPACE`), and every answer gives them back.
The order acts as `order:<requester>`, or as the key that signed it when signatures are
checked, on the libraries `ORDER_REQUESTER_LIBRARIES` gives the requester, and is written
to the audit log like a call to the API. An order that does not follow its schema is
answered with `invalid_order` when it names its request and its requester, and only logged
otherwise; a `store_attachment` whose only fault is its attachment is answered with
`invalid_attachment`. `revoke_read_grant` revokes only the grants an order of the same
requester, signed alike, was issued.
`docs/api/asyncapi.yaml` describes the orders and their answers.

## Development

```bash
npm ci
docker compose -f tests/compose.yaml up -d   # PostgreSQL, S3, GCS, Azure, WebDAV, RabbitMQ
npm run lint && npm run typecheck
npx vitest run                               # 90+ tests against real servers
```

On Windows run the tests from PowerShell: from Git Bash, vitest can load itself twice
because of how the drive letter is written.

The code follows one folder per feature under `src/modules`, one class per file, TSDoc on
every class and public member, and Zod at every edge. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Documentation

The full documentation is published on the Didactika documentation site, in English
and Spanish, from `docs/en` and `docs/es`:

- [Getting started](docs/en/getting-started/overview.md): what the service does,
  installation and a first request.
- [Concepts](docs/en/concepts/how-it-works.md) and [guides](docs/en/guides/upload-a-file.md):
  libraries and providers, files, grants, attachments, synchronisation, orders, deployment
  and operation.
- [Postman](docs/en/guides/postman.md): the collection in `docs/_assets/postman/`, built
  from the OpenAPI document.
- [Reference](docs/en/reference/api.md): API, events, errors, providers and every
  environment variable.
- [Performance](docs/en/studies/performance.md): measured figures and how to repeat them.
- [Technical documentation](docs/en/technical/README.md): domain model, requirements,
  use cases, analysis, design and the map to the code.
- [OpenAPI](docs/api/openapi.yaml) and [AsyncAPI](docs/api/asyncapi.yaml): the contracts,
  with examples; the tests check the service against both.
- [Changelog](CHANGELOG.md).
