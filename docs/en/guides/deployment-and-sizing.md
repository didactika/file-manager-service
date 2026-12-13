---
title: Deployment and sizing
summary: How many processes of each kind to run, the cores and memory they take, how the concurrency of the worker, the limits of calls to providers and the database connections relate, the traffic of uploads and reads through the service, and what to know about Docker Compose, Kubernetes, network policies and updates.
order: 120
---

This guide helps decide how many processes to run, with how much memory, and how the settings that limit work relate to each other. [Installation](page:getting-started/installation) gives the steps; [Environment variables](page:reference/environment-variables) every setting.

## How many processes

| Process | How many | Why |
|---|---|---|
| `api` | Two or more | It keeps no state, so copies are interchangeable behind a load balancer. The Kubernetes base runs two, the example overlay three, and a disruption budget keeps at least one up |
| `worker` | One, more when the queue grows | Workers claim jobs atomically and never take the same one. More workers run more notices, checks and orders at once |
| `publisher` | One | One is enough for the outbox; a second is safe, because each row is claimed with a lease and sent once. Not needed with `EVENTS_ENABLED=false` |
| `subscriber` | One | It only validates and stores orders. Not needed when no service sends orders |
| Migration | Once per version | Before the processes of the new version start |

Every process connects to PostgreSQL; only the publisher and the subscriber connect to RabbitMQ; only the API and the worker call the providers.

## Resources

| Process | Requests in the Kubernetes base | Limit | Notes |
|---|---|---|---|
| `api` | 100m CPU, 192 MiB | 512 MiB | Carries the content of uploads and reads through the service |
| `worker` | 100m CPU, 192 MiB | 512 MiB | |
| `publisher` | 50m CPU, 128 MiB | 256 MiB | |
| `subscriber` | 50m CPU, 128 MiB | 256 MiB | |
| Migration | 50m CPU, 128 MiB | 512 MiB | Runs once |

A study measured one API process on a laptop (Windows 11, Node.js 24, PostgreSQL 17 on the same machine, local disk module): 282 MiB at rest, and 61 MiB more while it streamed 1 GiB through the service, whether uploading or reading. Memory does not grow with the size of the content, because content is passed on as it arrives and never held whole. The same study measured 2328 reads of a file per second with 16 clients. See [Performance](page:studies/performance) for every figure and how it was measured.

## How the settings relate

### The worker

`WORKER_CONCURRENCY` (8) is split between the kinds of job:

| Job | Share | With 8 | With 16 |
|---|---|---|---|
| `PROVIDER_NOTIFICATION` | 40% | 3 | 6 |
| `UPLOAD_VERIFICATION` | 30% | 2 | 5 |
| `LIBRARY_SYNC_PAGE` | 20% | 2 | 3 |
| `ISSUE_READ_GRANT` | 20% | 2 | 3 |
| `STORE_ATTACHMENT` | 20% | 2 | 3 |
| `LIBRARY_SYNC`, `BATCH_UPDATE`, `BATCH_DELETE`, `RETENTION_CLEANUP` | Fixed | 1 each | 1 each |

Each share is rounded and at least 1, so a worker can run up to the sum of the column at once, more than `WORKER_CONCURRENCY`. Raise `WORKER_CONCURRENCY` when one kind keeps a backlog in `GET /v1/operations/queue`, or run another worker.

### Calls to providers

`PROVIDER_MAX_CONCURRENCY` (8) limits the calls at once *per provider module and per process*. With two API processes and one worker, up to 24 calls may reach one provider together. Lower it when a provider limits requests (it answers `429`), raise it when calls wait in the service while the provider has room. Every call that waits for its turn adds to the time of the request that needs it.

`PROVIDER_TIMEOUT_MS` (30 seconds) stops an HTTP call of the WebDAV and Bunny modules that takes longer; transfers of content have no time limit. `PROVIDER_MAX_ATTEMPTS` (4) is how many times a passing failure is tried in all.

### The database

Each process keeps its own pool of connections to PostgreSQL: at most `DB_CONNECTION_LIMIT` connections (10), and a query waits at most `DB_POOL_TIMEOUT` seconds (20) for a free one before it fails. Raise the limit of a worker whose `WORKER_CONCURRENCY` is high, since the jobs it runs at once share its pool. Count the processes of every kind when you size the connections of the database: the API, the workers, the publishers and the subscribers all hold connections. Behind a PgBouncer in transaction mode, set `DB_PGBOUNCER=true`.

`DB_TRANSACTION_MAX_WAIT_MS` (30 seconds) is how long a transaction waits for a connection, and `DB_TRANSACTION_TIMEOUT_MS` (5 minutes) how long it may run.

### Content through the service

For the local disk, WebDAV and Bunny Storage without a token key, every upload and every read passes through the API. Plan its network for it: the study measured 542 MiB/s uploading and 630 MiB/s reading 1 GiB on one machine. `PROXY_UPLOAD_MAX_BYTES` (5 GiB) caps an upload through the service. A proxy or ingress in front of the API must accept bodies that large and keep the connection open for the whole transfer.

With S3, Google Cloud Storage, Azure, Bunny Stream and a Bunny Storage zone with a token key, the content never touches the service: size the API for requests only.

### Grants

| Setting | Default | Relates to |
|---|---|---|
| `UPLOAD_GRANT_SECONDS` | 3600 | The time a client has to send the content. Raise it for very large uploads on slow links |
| `READ_GRANT_MAX_SECONDS` | 86400 | The longest life of a read grant, and the life of one created without `expires_in_seconds` |
| `READ_URL_SECONDS` | 300 | The life of each address of the provider a grant redirects to. A player reading a long video asks the grant again after it, spending a use |
| `UPLOAD_VERIFICATION_MAX_HOURS` | 48 | How long the worker keeps checking for content that did not arrive |

### Messages

The publisher reads the outbox every `PUBLISH_INTERVAL_MS` (2 seconds) and sends up to `PUBLISH_BATCH_SIZE` (100) events each time. A synchronisation that adopts many files writes two events per available file; the study published 4000 events for 2000 files. Lower the interval or raise the batch if events wait too long in the outbox. The subscriber holds up to `ORDER_PREFETCH` (16) orders at once.

### Retention

The worker deletes old records once every `RETENTION_INTERVAL_MS` (one hour), 5000 rows per statement. The `RETENTION_*` variables set how long each kind is kept; see [Operations](page:guides/operations). Shorter retention keeps the tables small; the audit log is kept a year by default.

## Docker Compose

The Compose file runs everything on one machine: it suits a single server, tests and installations with the local disk module. The API and the worker share the volume `local-files` at `/data`, which the local module needs. Only the API publishes a port. Put a reverse proxy with HTTPS in front of it, and set `PUBLIC_BASE_URL` to the public address.

## Kubernetes

The base deploys two API pods, one worker, one publisher, one subscriber and the migration job, with updates of the API that add a new pod before removing an old one. The worker has 60 seconds to stop, the others 30.

### Network policies

The base has two policies for incoming traffic:

| Policy | Pods | Allows |
|---|---|---|
| `file-manager` | API | Port 3000, from the pods of its namespace and from the namespace `ingress` |
| `file-manager-no-ingress` | Worker, publisher, subscriber | Nothing |

If your ingress controller lives in a namespace with another name, change the label of the policy. Outgoing traffic is not restricted; if you add egress policies, the API and the worker need the providers and the database, and the publisher and subscriber the database and the broker. The API must be reachable from wherever clients send uploads through the service and read grants, and from Bunny Stream when it sends notices.

### Secrets and files

| Secret | Mounted in | Holds |
|---|---|---|
| `file-manager-env` | Every pod, as variables | `DATABASE_URL`, `RABBITMQ_URL` |
| `file-manager-files` | API, worker, subscriber, at `/run/secrets/file-manager`, read-only, mode `0400` | `keys.json`, `master.key` |

The base mounts no directory of provider secrets and no keys for messages: add a secret of your own as a volume and point `SECRETS_DIR` and the `EVENT_*_FILE` variables at it. Only the API reads `keys.json`; the API and the worker read `master.key`.

The base mounts an empty directory at `/data` in each API and worker pod, private to the pod and lost with it. The local disk module needs one directory shared by every API and worker pod: mount a shared persistent volume there, or do not turn the module on, as the example overlay does (`PROVIDERS=s3,bunny-stream`).

## Updating

1. Read `CHANGELOG.md`.
2. Run the migration of the new version first. Migrations only add; the old processes keep working while it runs.
3. Roll out the new processes. The API stops taking connections and finishes its requests; the worker finishes or hands back its jobs within ten seconds; the publisher and subscriber finish what they hold. Jobs and messages live in the database, so nothing queued is lost.
4. Check `/health/ready`, the queue and the logs.
