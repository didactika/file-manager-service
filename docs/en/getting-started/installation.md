---
title: Installation
summary: What the service needs, how to start it with Docker Compose step by step, what each file is for, how to check that it runs, how to deploy it on Kubernetes and how to update it.
order: 20
---

This page installs the service from its repository. The first part uses Docker Compose on one machine; the second uses Kubernetes. Both use the files under `etc/` of the repository.

## Requirements

| What | Why | Notes |
|---|---|---|
| Docker with the Compose plugin | Runs the containers | The Compose file is `etc/compose/docker-compose.yaml` |
| PostgreSQL | Stores libraries, files, attachments, grants, tasks, the queue and the messages | The Compose file starts PostgreSQL 17. Any deployment needs one database for the service |
| RabbitMQ | Carries events and orders | Optional. Needed only to publish events or take orders. The Compose file starts RabbitMQ 4 with the `events` profile |
| A storage provider | Keeps the content | The local disk module needs nothing else. Any other provider needs an account and a bucket, container, zone, folder or video library of its own |
| Memory | Each process holds the content it streams only in small pieces | The Kubernetes base asks for 192 MiB for the API and the worker (512 MiB at most) and 128 MiB for the publisher and the subscriber (256 MiB at most). A study measured an API process at 282 MiB at rest and 61 MiB more while streaming 1 GiB, on a laptop; see [Performance](page:studies/performance) |
| A disk for the local module | The local module writes files under `LOCAL_STORAGE_ROOT` | The Compose file mounts the volume `local-files` at `/data` in the API and the worker |

## The images

| Image | Built from | What it holds |
|---|---|---|
| `ghcr.io/didactika/file-manager-service:1.0.0` | `Dockerfile`, target `runtime` | The four processes and the `keys` command |
| `ghcr.io/didactika/file-manager-service:1.0.0-migrate` | `Dockerfile`, target `migrate` | The database migrations, applied with `prisma migrate deploy` |

Both run as the user `node`, not as root. The runtime image starts the API by default (`node dist/main.api.js`); each process is chosen by its command. The runtime image also checks itself every 30 seconds by calling `/health/live` on `APP_PORT`; the Compose file turns that check off for the processes that have no HTTP server.

## Docker Compose

### 1. Prepare the configuration

```bash
cd etc/compose
cp file-manager.env.example file-manager.env
```

`file-manager.env` is read by `migrate`, `api`, `worker`, `publisher` and `subscriber`. The example:

| Variable | Example value | Meaning |
|---|---|---|
| `SERVICE_ENVIRONMENT` | `production` | The kind of environment |
| `DATABASE_URL` | `postgresql://file_manager:change-me@postgres:5432/file_manager` | The PostgreSQL container of the Compose file |
| `PUBLIC_BASE_URL` | `http://localhost:3000` | The address clients reach the API at. It builds the addresses of read grants and of uploads through the service, so it must be reachable by whoever uses them |
| `AUTH_KEYS_FILE` | `/run/secrets/file-manager/keys.json` | The file of service keys, written in step 3 |
| `SECRET_MASTER_KEY_FILE` | `/run/secrets/file-manager/master.key` | The master key that encrypts provider credentials, created in step 2 |
| `SECRETS_DIR` | `/run/secrets/file-manager/providers` | The directory of credentials written as `secret:<name>` |
| `LOCAL_STORAGE_ROOT` | `/data` | Where the local module keeps its libraries |
| `RABBITMQ_URL` | `amqp://file-manager:change-me@rabbitmq:5672` | The RabbitMQ container of the Compose file |
| `ORDER_QUEUE`, `ORDER_PREFETCH`, `ORDER_MAX_ATTEMPTS`, `ORDER_RETRY_DELAY_MS` | `file-manager.orders`, `16`, `5`, `10000` | The queue of the subscriber and how it retries an order it could not store |

Every variable is described in [Environment variables](page:reference/environment-variables).

### 2. Create the master key and the folder of secrets

```bash
mkdir -p secrets/providers
openssl rand -base64 32 > secrets/master.key
```

| Command | What it does |
|---|---|
| `mkdir -p secrets/providers` | Creates the folder `secrets`, mounted read-only into every container at `/run/secrets/file-manager`, and inside it `providers`, the folder of `SECRETS_DIR` |
| `openssl rand -base64 32 > secrets/master.key` | Writes 32 random bytes in base64: the master key. The API and the worker refuse to start if the file does not hold exactly 32 bytes |

> [!WARNING]
> Keep a copy of `master.key` somewhere safe. Credentials written through the API are encrypted with it; without the same key, the service cannot read them back and every library has to be given its credentials again.

### 3. Create a service key

```bash
docker compose run --rm --no-deps --entrypoint node api dist/main.keys.js \
  --id admin --scopes files:read,files:write,files:delete,attachments:write,grants:create,libraries:admin,operations:read
```

| Part | Meaning |
|---|---|
| `docker compose run --rm --no-deps` | Runs one container of the `api` service once, without starting the database, and removes it afterwards |
| `--entrypoint node api dist/main.keys.js` | Runs the `keys` command of the image instead of the API |
| `--id admin` | The name of the key: letters, digits, `_` and `-`, up to 64. It becomes part of the key and names who made each request in the audit log |
| `--scopes …` | What the key may do. These seven scopes allow every call of the guides |
| `--libraries <list>` | Optional: the libraries the service key may see, each as `<provider>/<external id>`, or `<provider>` for every library of a provider, such as `s3/media-example,bunny-stream`; `*`, every library, by default |
| `--expires <date>` | Optional: a date, or a date and time with `Z` or an offset, in ISO 8601, after which the key stops working |

The command prints two things:

```text
Key (shown once, give it to whoever will use it):
fmk_admin.…

Entry for AUTH_KEYS_FILE:
{
  "id": "admin",
  "hash": "$argon2id$…",
  "scopes": ["files:read", "files:write", "files:delete", "attachments:write", "grants:create", "libraries:admin", "operations:read"],
  "libraries": "*"
}
```

Keep the key: it is not stored anywhere and cannot be shown again. Write the entry into `secrets/keys.json`, inside a list named `keys`:

```json
{
  "keys": [
    {
      "id": "admin",
      "hash": "$argon2id$…",
      "scopes": ["files:read", "files:write", "files:delete", "attachments:write", "grants:create", "libraries:admin", "operations:read"],
      "libraries": "*"
    }
  ]
}
```

The file holds only the fingerprint of the key, never the key itself. [Authentication](page:guides/authentication) explains how to add, rotate and revoke keys.

### 4. Start

Without the message bus:

```bash
POSTGRES_PASSWORD=change-me docker compose up -d
```

`POSTGRES_PASSWORD` is the password of the PostgreSQL container; it must match the password inside `DATABASE_URL`. Use your own in both places.

Docker Compose then:

1. starts PostgreSQL and waits until it answers;
2. runs `migrate` once, which creates the schemas and tables;
3. starts `api` and `worker` once the migration has ended.

The API listens on port 3000 of the machine (`FILE_MANAGER_PORT` changes it). No other process publishes a port.

Without the profile, the Compose file sets `EVENTS_ENABLED=false` in every process: no events are written and the service works through its API alone.

With the message bus, give `EVENTS_ENABLED=true` in the shell and add the profile `events`:

```bash
EVENTS_ENABLED=true POSTGRES_PASSWORD=change-me docker compose --profile events up -d
```

The profile also starts RabbitMQ, the `publisher` and the `subscriber`, and `EVENTS_ENABLED=true` turns the outbox on in every process. The Compose file sets `EVENTS_ENABLED` itself, from the shell, so it is not read from `file-manager.env`. The RabbitMQ container uses `RABBITMQ_PASSWORD` (`change-me` by default), which must match the one inside `RABBITMQ_URL`.

### 5. Check

```bash
curl http://localhost:3000/health/ready
```

```json
{ "status": "ok", "checks": { "database": "ok" } }
```

Then check that the key works:

```bash
curl -H "authorization: Bearer fmk_admin.…" http://localhost:3000/v1/providers
```

A `200` with the list of provider modules confirms that the API, the database and the key work. A `401` means the key is wrong or the keys file was refused; `docker compose logs api` says which. `docker compose logs worker` shows `Started, polling from 500ms up to 5000ms` once the worker runs.

[First request](page:getting-started/first-request) registers a library and stores a first file.

### What each file is for

| File | Purpose |
|---|---|
| `etc/compose/docker-compose.yaml` | The services `migrate`, `api`, `worker`, `publisher`, `subscriber`, `postgres` and `rabbitmq`, with a read-only root file system, a temporary `/tmp`, no Linux capabilities and no way to gain privileges |
| `etc/compose/file-manager.env` | The configuration of the processes and of the migration |
| `etc/compose/secrets/keys.json` | The fingerprints of the service keys |
| `etc/compose/secrets/master.key` | The master key of the credentials |
| `etc/compose/secrets/providers/` | Files of credentials referenced as `secret:<name>` |

The Compose file keeps three volumes: `postgres-data` for the database, `rabbitmq-data` for the broker and `local-files` for the libraries of the local module, shared by the API and the worker. It also reads, from the shell, `FILE_MANAGER_IMAGE` and `FILE_MANAGER_MIGRATE_IMAGE` (the images to run), `FILE_MANAGER_ENV_FILE` (another configuration file), `FILE_MANAGER_PORT` (the port of the API on the machine), `EVENTS_ENABLED` (`false` by default), `POSTGRES_PASSWORD` (required) and `RABBITMQ_PASSWORD`.

## Kubernetes

The folder `etc/kubernetes` holds a base and an example overlay for Kustomize.

| File | What it creates |
|---|---|
| `base/service-account.yaml` | A service account without a token mounted |
| `base/migrate-job.yaml` | A job that applies the migrations |
| `base/api-deployment.yaml` | Two copies of the API, with readiness on `/health/ready`, liveness on `/health/live` and updates that never leave fewer copies running |
| `base/api-service.yaml` | A service on port 80 in front of the API |
| `base/worker-deployment.yaml` | One worker, with 60 seconds to stop |
| `base/publisher-deployment.yaml`, `base/subscriber-deployment.yaml` | One publisher and one subscriber |
| `base/pod-disruption-budget.yaml` | At least one API pod stays up during voluntary disruptions |
| `base/network-policy.yaml` | Only the API takes traffic, on port 3000, from its namespace and from the namespace `ingress`; the worker, publisher and subscriber take none |
| `base/kustomization.yaml` | The config map `file-manager-config` and the image names |
| `overlays/example/kustomization.yaml` | The namespace `files`, the public address, the providers turned on, events, three copies of the API and the two secrets |

The config map of the base sets `SERVICE_ENVIRONMENT=production`, `APP_PORT=3000`, the paths of the keys file, the master key and the secrets directory, `LOCAL_STORAGE_ROOT=/data`, `EVENT_NAMESPACE=file-manager` and `EVENT_EXCHANGE=events`. The base expects two secrets, which the example overlay generates from files:

| Secret | From | Holds |
|---|---|---|
| `file-manager-env` | `file-manager.env` | `DATABASE_URL` and `RABBITMQ_URL` |
| `file-manager-files` | `secrets/keys.json`, `secrets/master.key` | The service keys and the master key, mounted at `/run/secrets/file-manager` in the API, the worker and the subscriber |

### Steps

1. Copy the overlay and write its files:

   ```bash
   cp -r etc/kubernetes/overlays/example etc/kubernetes/overlays/production
   cd etc/kubernetes/overlays/production
   cp file-manager.env.example file-manager.env
   mkdir -p secrets
   openssl rand -base64 32 > secrets/master.key
   ```

2. Set `DATABASE_URL` and `RABBITMQ_URL` in `file-manager.env`, and write `secrets/keys.json` as in step 3 of Docker Compose. The overlay's `.gitignore` keeps both out of the repository.
3. In `kustomization.yaml`, set `PUBLIC_BASE_URL`, `PROVIDERS` and any other variable in the config map.
4. Apply:

   ```bash
   kubectl apply -k etc/kubernetes/overlays/production
   ```

5. Check:

   ```bash
   kubectl -n files get pods
   kubectl -n files logs deploy/file-manager-worker
   ```

The example overlay sets `TRUST_PROXY=true`, because the API is reached through an ingress, and turns on only `s3` and `bunny-stream`.

> [!NOTE]
> The base mounts an empty directory at `/data` in each API and worker pod. It belongs to that pod alone and is lost when the pod goes away, so the local module is not usable as the base comes; mount a shared persistent volume at `LOCAL_STORAGE_ROOT` if you need it. The base also mounts no directory of provider secrets and no keys for signing or sealing messages: add a secret and a volume of your own, and point `SECRETS_DIR` or the `EVENT_*_FILE` variables at them, when you use them.

## Updating

1. Read `CHANGELOG.md` for the version.
2. Run the migration image of the new version before the processes of the new version start. With Docker Compose, `docker compose pull` and `docker compose up -d` (with `EVENTS_ENABLED=true` and `--profile events` if you use them) do both, because every process waits for `migrate`. With Kubernetes, change the image tags in the overlay; the migration job has the same name in every version, so delete the finished job of the previous version before applying.
3. The processes stop cleanly on `SIGTERM`: the API stops taking connections and finishes the requests in flight, the worker finishes or hands back its jobs within ten seconds, and the subscriber and the publisher finish the messages they hold. Nothing that is queued is lost: jobs and messages live in the database.
