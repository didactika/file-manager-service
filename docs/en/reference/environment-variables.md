---
title: Environment variables
summary: Every variable of the four processes, of the migration, of the keys command and of the Compose file, with its default, the processes that read it, the values it accepts and when to change it.
order: 10
---

The service is configured only through environment variables. This page lists all of them.

How to read the tables:

- **Read by** names the processes that use the variable: `api`, `worker`, `publisher`, `subscriber`, `migrate` (the migration image). "All" means the four processes. Each process validates only the groups of variables it needs and never asks for one it does not use; where a process validates a group but uses only part of it, the notes say so.
- **Default** is the value used when the variable is not set. An empty value counts as not set. "None" means there is no default; "required" means the process does not start without it.
- Every process checks its variables when it starts. With a missing or wrong value it stops at once and lists every problem: `The <runtime> environment is not usable:`.
- Lists are written as values separated by commas; spaces around them do not count.
- Yes-or-no values are written `true` or `false`; any other text is refused.

The `keys` command (`dist/main.keys.js`) reads no variable: it takes everything from its options.

In the Compose setup every process reads `file-manager.env`, except `EVENTS_ENABLED`, which the Compose file sets from the shell. In Kubernetes they come from the config map `file-manager-config` and the secret `file-manager-env`.

## Service

| Variable | Default | Read by | Values | What it does |
|---|---|---|---|---|
| `SERVICE_NAME` | `file-manager-service` | All | Text | The name of the service. It changes no behaviour in this version |
| `SERVICE_ENVIRONMENT` | `production` | All | `development`, `test`, `production` | The kind of environment. It sets the default log level, and outside `production` the processes also read a `.env` file from their working directory. The image sets `production`; leave it so in any deployment |
| `SERVICE_LOG_LEVEL` | `INFO` in production, `DEBUG` otherwise | All | `ERROR`, `WARN`, `INFO`, `DEBUG`, `VERBOSE`, `NONE` | How much each process writes to its log. Raise it to `DEBUG` to see why jobs were skipped; `NONE` silences the log |

Each process sets `RUNTIME_NAME` by itself when it starts, to `api`, `worker`, `publisher` or `subscriber`, and loads its modules and validates its variables by it; do not set it. The image sets `NODE_ENV=production`. `NODE_EXTRA_CA_CERTS`, a variable of Node.js itself, adds a certificate authority, which a broker with a private certificate needs.

## Database

| Variable | Default | Read by | Values | What it does |
|---|---|---|---|---|
| `DATABASE_URL` | Built from the `DB_*` variables | All, `migrate` | An address starting with `postgres://` or `postgresql://` | The PostgreSQL database of the service. Set it, or set the `DB_*` variables below |
| `DB_HOST` | `localhost` | All, `migrate` | Host name | Host of the database, used only when `DATABASE_URL` is not set |
| `DB_PORT` | `5432` | All, `migrate` | Port | Port of the database, used only when `DATABASE_URL` is not set |
| `DB_NAME` | `file_manager` | All, `migrate` | Text | Name of the database, used only when `DATABASE_URL` is not set |
| `DB_USERNAME` | `postgres` | All, `migrate` | Text | User, used only when `DATABASE_URL` is not set |
| `DB_PASSWORD` | `postgres` | All, `migrate` | Text | Password, used only when `DATABASE_URL` is not set. Always change it |
| `DB_CONNECTION_LIMIT` | `10` | All, `migrate` | Whole number, at least 1 | The largest number of connections in the pool of each process. Taken from this variable, or else from `connection_limit` in `DATABASE_URL`, or else 10. Raise it for a worker with a high `WORKER_CONCURRENCY`. Also written into the composed address, which the migration uses |
| `DB_POOL_TIMEOUT` | `20` | All, `migrate` | Seconds, at least 0 | How long a query waits for a free connection of the pool; `0` waits without limit. Taken from this variable, or else from `pool_timeout` in `DATABASE_URL`, or else 20. Also written into the composed address |
| `DB_PGBOUNCER` | Not set | All, `migrate` | `true` | Adds `pgbouncer=true` to the composed address. Set it when `DB_HOST` is a PgBouncer in transaction mode. Written into the address only when `DATABASE_URL` is not set. Every connection opens with `jit=off` unless the address is behind a PgBouncer (this variable, or `pgbouncer=true` in `DATABASE_URL`), which refuses that startup option: there, turn JIT off for the role (`ALTER ROLE ... SET jit = off`) |
| `DB_TRANSACTION_MAX_WAIT_MS` | `30000` | All | Whole number, at least 1 | Longest wait, in milliseconds, to start a database transaction |
| `DB_TRANSACTION_TIMEOUT_MS` | `300000` | All | Whole number, at least 1 | Longest duration, in milliseconds, of a database transaction |

The migration image composes the same address and, when a `.env` file exists in its working directory, reads it first.

## API

| Variable | Default | Read by | Values | What it does |
|---|---|---|---|---|
| `PUBLIC_BASE_URL` | Required | `api`, `worker` | An `http://` or `https://` address | The address clients reach the API at. It builds the address of every read grant (`<PUBLIC_BASE_URL>/v1/content/<token>`), of every upload through the service (`<PUBLIC_BASE_URL>/v1/uploads/<token>`) and the `type` of every error. A trailing slash is removed. The worker uses it for the grants it issues by order |
| `APP_PORT` | `3000` | `api` | 1 to 65535 | Port the API listens on. The health check of the image calls this port |
| `CORS_ORIGINS` | Empty | `api` | Origins separated by commas | Web origins whose pages may call the API from a browser. Empty keeps that access off |
| `RATE_LIMIT_PER_MINUTE` | `600` | `api` | Whole number, at least 1 | Requests a minute allowed to one identity, and failed authentications and requests to the routes without a credential from one address (the health routes, and a public route an extension marks `OutsideRateLimit`, are not counted). Above it the API answers `429 rate_limited` |
| `WEBHOOK_RATE_LIMIT_PER_MINUTE` | `60` | `api` | Whole number, at least 1 | Notices a minute one address may send about one library, counted by each process; above it the notice answers `429` before its signature is checked |
| `GRANT_STREAM_CHECK_SECONDS` | `30` | `api` | 1 to 3600 | How often a content streamed under a read grant checks the grant again; a revoked grant cuts the stream at the next check |
| `BODY_LIMIT_BYTES` | `16777216` | `api` | Whole number, at least 1024 | Largest JSON body, 16 MiB by default. It bounds attachments sent in JSON; content uploaded through the service has its own limit, `PROXY_UPLOAD_MAX_BYTES` |
| `TRUST_PROXY` | `false` | `api` | `true`, `false` | Read the address of the client from `X-Forwarded-For`. Set it to `true` only when the API is behind a proxy you control; otherwise callers could forge their address. The Kubernetes example sets `true` |
| `EXTENSION_MODULES` | Empty | `api` | Names separated by commas | Extension modules to load from `src/modules/extensions/<name>/`. The service ships none; a name that is not in the image stops the API at start |
| `CONTRACTS_DIR` | `docs/api` | `api` | A directory | Where `openapi.yaml` and `asyncapi.yaml` are read from to serve them at `/v1/openapi.*` and `/v1/asyncapi.*`. The image carries them at the default place |

The worker validates this group too, so `PUBLIC_BASE_URL` is required in it; it uses no other variable of the group.

## Access

| Variable | Default | Read by | Values | What it does |
|---|---|---|---|---|
| `AUTH_KEYS_FILE` | None | `api` | A path | The file of service keys, read again when it changes. Set it, `AUTH_JWT_ISSUER` or both |
| `AUTH_KEYS_RELOAD_SECONDS` | `30` | `api` | Whole number, at least 1 | How often, at most, the keys file is checked for changes |
| `AUTH_JWT_ISSUER` | None | `api` | Text | The issuer whose tokens are accepted, as in their `iss`. Without it, tokens are not accepted |
| `AUTH_JWT_AUDIENCE` | None | `api` | Text | The `aud` tokens must carry. Required with `AUTH_JWT_ISSUER` |
| `AUTH_JWT_JWKS_URL` | None | `api` | An `http://` or `https://` address | Where the issuer publishes its public keys. This or `AUTH_JWT_PUBLIC_KEY_FILE` is required with `AUTH_JWT_ISSUER` |
| `AUTH_JWT_PUBLIC_KEY_FILE` | None | `api` | A path | A file with a JWKS document or one PEM public key, instead of the JWKS address |
| `AUTH_JWT_ALGORITHMS` | `RS256,PS256,ES256,EdDSA` | `api` | Algorithm names separated by commas | The signature algorithms accepted. With a PEM file, the first one reads the key |
| `AUTH_JWT_SCOPE_CLAIM` | `scope` | `api` | Text | The claim that holds the scopes, as text separated by spaces or as a list |
| `AUTH_JWT_LIBRARIES_CLAIM` | `libraries` | `api` | Text | The claim that holds the libraries, as a list or `"*"`. A token without it sees no library |

## Secrets of the providers

| Variable | Default | Read by | Values | What it does |
|---|---|---|---|---|
| `SECRET_MASTER_KEY_FILE` | Required | `api`, `worker` | A path | A file of 32 random bytes in base64 that encrypts the credentials written as values. Read at start; a file that does not hold 32 bytes stops the process. Keep a copy: without it, those credentials are lost |
| `SECRETS_DIR` | None | `api`, `worker` | A path | A directory of files mounted by the platform, for credentials written as `secret:<name>`. Without it, such credentials answer `422 secret_store_not_configured` |

## Providers

| Variable | Default | Read by | Values | What it does |
|---|---|---|---|---|
| `PROVIDERS` | `local,s3,gcs,azure-blob,webdav,bunny-stream,bunny-storage` | `api`, `worker` | Module names separated by commas, at least one | The provider modules turned on. A library of a module left out answers `422 provider_not_available`. Turn on only what you use |
| `PROVIDER_MAX_CONCURRENCY` | `8` | `api`, `worker` | 1 to 256 | Calls at once to one provider module, in each process. Lower it when a provider answers `429` |
| `PROVIDER_TIMEOUT_MS` | `30000` | `api`, `worker` | Whole number, at least 100 | Longest call of any provider module about something (a state, a listing, a deletion), in milliseconds; the attempt is given up then even when the client library of the provider does not listen |
| `PROVIDER_IDLE_TIMEOUT_MS` | `120000` | `api`, `worker` | Whole number, at least 1000 | A transfer of content of any provider module, which may rightly last hours, is aborted when no byte moves either way for this long, while it sends and while its answer is read |
| `PROVIDER_MAX_ATTEMPTS` | `4` | `api`, `worker` | 1 to 20 | Attempts in all for a call that fails with a passing error. Writes of content are tried once |
| `LOCAL_STORAGE_ROOT` | `./data` | `api`, `worker` | A path | The directory of the libraries of the local module. The default is relative to the working directory, which is on the read-only file system of the image: the Compose file and the Kubernetes base set `/data`. The API and the worker must see the same directory |
| `UPLOAD_GRANT_SECONDS` | `3600` | `api` | 60 to 604800 | Life of an upload grant, in seconds |
| `READ_GRANT_MAX_SECONDS` | `86400` | `api`, `worker` | 60 to 2592000 | Longest life of a read grant, and the life of one created without `expires_in_seconds`, through the API or by order |
| `READ_URL_SECONDS` | `300` | `api` | 30 to 604800 | Life of the signed address of the provider a read grant redirects to |
| `PROXY_UPLOAD_MAX_BYTES` | `5368709120` | `api` | Whole number, at least 1024 | Largest content uploaded through the service, 5 GiB by default; also checked against `size_bytes` when a file is created in a library without direct uploads |
| `SOURCE_URL_ALLOWED_HOSTS` | Empty: any public host | `api` | Host names separated by commas | The only hosts `source_url` may name. Empty allows any host that resolves to public addresses |
| `ALLOW_PRIVATE_NETWORKS` | `false` | `api` | `true`, `false` | `true` lets `source_url` be plain HTTP and reach private, loopback and reserved addresses. Meant for tests; leave it `false`. The name is resolved when the address is checked and fetched later by the provider: a name whose answer changes in between is only stopped by the network of the provider; list the hosts in `SOURCE_URL_ALLOWED_HOSTS` where it matters |
| `UPLOAD_VERIFICATION_MAX_HOURS` | `48` | `api`, `worker` | Whole number, at least 1 | How long the content of a new file is waited for (`expires_at`, by the database clock); past it the file becomes `expired`, what the provider reserved is removed and `file_expired` is published |
| `RETENTION_DELETED_RECORD_DAYS` | `30` | `api`, `worker` | Days, at least 1 | How long the mark of a deleted file lasts, by the database clock (`expires_at` of the mark). While it lasts, a notice or a synchronisation does not bring the file back and the file answers `410`; then it no longer counts and retention sweeps it |
| `RENDITIONS_CACHE_SECONDS` | `300` | `api`, `worker` | 0 to 604800 | How long the renditions a provider told for a file are trusted before they are asked again; lists of files never ask for those still fresh |
| `LIBRARY_CACHE_SECONDS` | `30` | `api`, `worker` | 0 to 3600 | How long a process keeps a library open, with its credentials decrypted, keyed by the last change of the library or its credentials; `0` opens it on every call |

The worker validates every variable of this group but uses only those its jobs need.

## Bunny account

| Variable | Default | Read by | Values | What it does |
|---|---|---|---|---|
| `BUNNY_ACCOUNT_KEY` | None | `api` | The account API key, or `secret:<name>` of `SECRETS_DIR` | The key of a Bunny account. Only the Bunny routes under `/v1/providers` use it, to create or find video libraries and storage zones and register them; each library keeps working with its own key. Without it those routes answer `422 bunny_account_not_configured` |
| `BUNNY_ACCOUNT_API_URL` | `https://api.bunny.net` | `api` | An `http://` or `https://` address | The address of the account API of Bunny. A trailing slash is removed |

## Events

| Variable | Default | Read by | Values | What it does |
|---|---|---|---|---|
| `EVENTS_ENABLED` | `true` | `api`, `worker`, `subscriber` | `true`, `false` | Whether events are written to the outbox. With `false` the service works through its API alone: no event is published and no order is answered. The publisher validates it but does not use it |
| `EVENT_NAMESPACE` | `file-manager` | All | Lowercase letters, digits, `.`, `_` and `-` | The first part of every routing key of the service, and the namespace of its rows in the outbox and inbox. The orders are taken at `<EVENT_NAMESPACE>.issue_read_grant` and `<EVENT_NAMESPACE>.store_attachment` |
| `EVENT_MAX_BYTES` | `1048576` | `api`, `worker`, `subscriber` | Whole number, at least 4096 | Largest event written, 1 MiB by default. A larger one fails the change that writes it |

## Message bus

| Variable | Default | Read by | Values | What it does |
|---|---|---|---|---|
| `RABBITMQ_URL` | Required | `publisher`, `subscriber` | An `amqp://` or `amqps://` address with user, password, host, port and virtual host | The broker. `amqps://` uses TLS |
| `EVENT_EXCHANGE` | `events` | `publisher`, `subscriber` | Lowercase letters, digits, `.`, `_` and `-` | The topic exchange events are published on and orders are taken from |
| `PUBLISH_INTERVAL_MS` | `2000` | `publisher` | Whole number, at least 100 | How often the publisher looks for events in the outbox |
| `PUBLISH_BATCH_SIZE` | `100` | `publisher` | 1 to 10000 | Events sent each time |
| `OUTBOX_ORDER_RETRY_MS` | `60000` | `publisher` | 1000 or more | Wait before an order is sent again when its receiver has no queue yet. A fact of the service that nobody listens to is not sent again: it counts as published |
| `RESILIENTMQ_METRICS_ENABLED` | `true` | `publisher`, `subscriber` | `true`, `false` | Whether the messaging library records its metrics in `resilientmq.metric_events`, which the `messaging` block of `GET /v1/operations/metrics` reads |

## Message security

| Variable | Default | Read by | Values | What it does |
|---|---|---|---|---|
| `EVENT_SIGNING_KEY_FILE` | None | `api`, `worker`, `subscriber` | A path to an Ed25519 private key in PEM | Signs every message the process writes to the outbox. Without it, messages go unsigned |
| `EVENT_SIGNATURE_CHECK` | `off` | `subscriber` | `off`, `verify`, `require` | How the signatures of the orders are checked. `verify` rejects wrong signatures and takes unsigned orders; `require` rejects anything not signed by a trusted key allowed for its type. Other than `off`, needs `EVENT_TRUSTED_KEYS_FILE` |
| `EVENT_TRUSTED_KEYS_FILE` | None | `subscriber` | A path to `{"keys": [{"name", "public_key", "types"}]}` | The public keys whose signatures are trusted, and the types each may sign |
| `EVENT_ENCRYPTION_KEY_FILE` | None | `subscriber` | A path to one or more X25519 private keys in PEM | Opens any field sealed for this service. Several keys may be listed for a rotation |
| `EVENT_ENCRYPTION_CHECK` | `off` | `subscriber` | `off`, `require` | `require` rejects an order whose expected sealed fields come in clear; the orders of this service expect none. Needs `EVENT_ENCRYPTION_KEY_FILE` |
| `EVENT_RECIPIENT_KEYS_FILE` | None | `worker` | A path to `{"keys": [{"namespace", "public_key"}]}` | The X25519 public keys of the requesters, by namespace. `grant.url` of `read_grant_issued` is sealed for the requester whose namespace is listed |

The `api`, the `worker` and the `subscriber` all validate these six variables and load every file they name at start; a file that is named but missing or broken stops the process. The files are read only at start: restart after changing one.

## Subscriber

| Variable | Default | Read by | Values | What it does |
|---|---|---|---|---|
| `ORDER_QUEUE` | `file-manager.orders` | `subscriber` | Lowercase letters, digits, `.`, `_` and `-` | The durable queue the subscriber reads orders from, bound to `EVENT_EXCHANGE` with the two routing keys of the orders |
| `ORDER_RETRY_QUEUE` | `<ORDER_QUEUE>.retry` | `subscriber` | Lowercase letters, digits, `.`, `_` and `-` | Queue where a message that could not be stored waits `ORDER_RETRY_DELAY_MS` before it is tried again |
| `ORDER_DEAD_LETTER_QUEUE` | `<ORDER_QUEUE>.dead` | `subscriber` | Lowercase letters, digits, `.`, `_` and `-` | Queue of the messages that ran out of attempts. It can be one queue shared with other services |
| `ORDER_PREFETCH` | `16` | `subscriber` | 1 to 1000 | Orders held at once |
| `ORDER_MAX_ATTEMPTS` | `5` | `subscriber` | 1 to 100 | Deliveries of an order that could not be stored before it goes to `ORDER_DEAD_LETTER_QUEUE` |
| `ORDER_RETRY_DELAY_MS` | `10000` | `subscriber` | Whole number, at least 100 | How long an order that could not be stored waits in `ORDER_RETRY_QUEUE` |
| `EVENT_SIGNATURE_CHECK_OFF_ACCEPTED` | `false` | `subscriber` | `true`, `false` | A deployed subscriber (`SERVICE_ENVIRONMENT` or `NODE_ENV` `production`) refuses to start while `EVENT_SIGNATURE_CHECK` is `off`: anybody who can publish to the exchange could order grants. `true` starts it anyway, as a decision written where it is deployed |

## Worker

| Variable | Default | Read by | Values | What it does |
|---|---|---|---|---|
| `WORKER_CONCURRENCY` | `8` | `worker` | 1 to 256 | Jobs at once, split between the kinds of job: 40% notices, 30% upload checks, 20% each for synchronisation pages, read grants and attachments of orders, and one each for the rest |
| `WORKER_MAX_ATTEMPTS` | `10` | `worker` | 1 to 50 | Attempts of a job before it ends `FAILED`. With 10, the waits between them go up to 2, 4, 8 … 512 seconds |
| `WORKER_POLL_MIN_MS` | `500` | `worker` | Whole number, at least 50 | First wait, in milliseconds, after the queue is found empty |
| `WORKER_POLL_MAX_MS` | `5000` | `worker` | Whole number, at least 100 | Longest wait between looks when the queue stays empty. Also sets the lease of a job: ten times this value, and at least five minutes |
| `UPLOAD_VERIFICATION_INTERVAL_MS` | `5000` | `api`, `worker` | Whole number, at least 500 | How often the worker looks for the content of a new file during its first two minutes. It then looks every 3 intervals until a quarter of an hour, every 12 until an hour and every 60 after that |
| `LIBRARY_SYNC_INTERVAL_MINUTES` | `0` | `worker` | 0 to 10080 | Minutes between the synchronisations the worker starts on its own of every library whose provider lists its files; `0` turns them off |
| `LIBRARY_SYNC_MAX_DELETE_PERCENT` | `20` | `worker` | 0 to 100 | A synchronisation, scheduled or asked for, that would remove more than this share of the files of a library removes none and raises `notification_generated`; so does one that finds a library with files listed empty |
| `LIBRARY_SYNC_MAX_CONFIRMATIONS` | `1000` | `worker` | 0 to 1000000 | A file a synchronisation did not list is removed only once its provider says it does not have it, one call per file; past this many calls the rest is held back and the task ends `partial` |
| `JOB_MAX_RUNTIME_MS` | `900000` | `worker` | Whole number, at least 1000 | Longest run of one job, of any kind: past it the run counts as a failed attempt, every provider call it still makes is aborted, and the job is tried again with the backoff of the worker |
| `ORDER_REQUESTER_LIBRARIES` | Empty | `worker` | `<requester>=<library>\|<library>,<requester>=*` | Which libraries the orders of each requester reach, a library being `<provider>` or `<provider>/<external id>`; a requester not listed reaches none and its orders are refused as `file_not_found`. Empty keeps every order reaching every library, and the worker says so once |
| `ORDER_PENDING_RETRY_MS` | `30000` | `worker` | Whole number, at least 100 | How often an order for a grant of a file whose content has not arrived, or that its provider prepares, looks again; it is answered when the grant is issued or the file fails or expires |
| `OUTBOX_ANSWER_ALERT_ATTEMPTS` | `10` | `worker` | 1 to 1000 | After this many returns of the broker, an answer to an order nobody takes, except those to `revoke_read_grant`, raises `notification_generated` (`order_answer_undeliverable`); the answer stays and is tried again |
| `AUTH_KEYS_FILE`, `AUTH_KEYS_RELOAD_SECONDS` | None, `30` | `api`, `worker` | As in [Access](#access) | The worker reads the keys file too, to check again when a batch runs the key that asked for it: a key removed, disabled or expired fails the task (`requester_revoked`), a scope removed fails it (`scope_missing`). Without it, a batch runs with the access it had when it was asked for |
| `RETENTION_INTERVAL_MS` | `3600000` | `worker` | Whole number, at least 1000 | How often the worker queues the deletion of old records |
| `RETENTION_FINISHED_JOB_DAYS` | `7` | `worker` | Days, at least 1 | Jobs completed, canceled or skipped, from their last change |
| `RETENTION_FAILED_JOB_DAYS` | `30` | `worker` | Days, at least 1 | Jobs failed, from their last change, and the answers kept for orders in `operations.order_answer`, which outlive the messages of the outbox and the inbox |
| `RETENTION_PROVIDER_CALL_DAYS` | `30` | `worker` | Days, at least 1 | Rows of `operations.provider_call` |
| `RETENTION_AUDIT_DAYS` | `365` | `worker` | Days, at least 1 | Lines of `operations.audit_log`, and the counts of refused notices in `operations.notice_rejection` |
| `RETENTION_MESSAGE_DAYS` | `7` | `worker` | Days, at least 1 | Events already published, from when they were written, and orders of the inbox already handled, from when they were received |
| `RETENTION_METRIC_DAYS` | `30` | `worker` | Days, at least 1 | Metrics of the messaging library |
| `RETENTION_TASK_DAYS` | `30` | `worker` | Days, at least 1 | Tasks, from their end |
| `RETENTION_GRANT_DAYS` | `7` | `worker` | Days, at least 1 | Read grants, from their revocation or expiry |

## Docker Compose

These are read by `etc/compose/docker-compose.yaml` from the shell, not by the processes:

| Variable | Default | What it does |
|---|---|---|
| `FILE_MANAGER_IMAGE` | `ghcr.io/didactika/file-manager-service:1.0.0` | The image of the four processes |
| `FILE_MANAGER_MIGRATE_IMAGE` | `ghcr.io/didactika/file-manager-service:1.0.0-migrate` | The migration image |
| `FILE_MANAGER_ENV_FILE` | `./file-manager.env` | The configuration file every process reads |
| `FILE_MANAGER_PORT` | `3000` | The port of the machine the API is published on |
| `EVENTS_ENABLED` | `false` | Passed to every process. Set `true` with `--profile events` |
| `POSTGRES_PASSWORD` | Required | The password of the PostgreSQL container; must match `DATABASE_URL` |
| `RABBITMQ_PASSWORD` | `change-me` | The password of the user `file-manager` of the RabbitMQ container; must match `RABBITMQ_URL` |

## Benchmark tool

`tools/bench.mjs`, used by [Performance](page:studies/performance), reads `BENCH_BASE_URL` (`http://127.0.0.1:3000`), `BENCH_KEY` (required), `BENCH_FILES` (`500`), `BENCH_CONCURRENCY` (`16`) and `BENCH_UPLOAD_MIB` (`256`). No process of the service reads them.

## Who reads what

| Group | `api` | `worker` | `publisher` | `subscriber` |
|---|---|---|---|---|
| Service, database | Yes | Yes | Yes | Yes |
| API | Yes | Validated; uses `PUBLIC_BASE_URL` | | |
| Access | Yes | | | |
| Secrets, providers | Yes | Yes | | |
| Events | Yes | Yes | `EVENT_NAMESPACE` | Yes |
| Message bus | | | Yes | Yes |
| Message security | Yes | Yes | | Yes |
| Subscriber | | | | Yes |
| Worker | | Yes | | |
