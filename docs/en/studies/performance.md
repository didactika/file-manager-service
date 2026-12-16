---
title: Performance
summary: What the service was measured to do on version 1.0.0, how it was measured, the figures for requests, content through the service and synchronisation, what they say and do not say, and how to repeat the measurement.
order: 10
---

These figures were measured on version 1.0.0, so that a deployment knows what to expect and a change can be compared against them. They measure the service itself: its API, its database work and the content it passes through, not the speed of any cloud provider.

## What was measured, and how

| Aspect | Setting |
|---|---|
| Machine | One laptop: Windows 11, Node.js 24, a laptop processor |
| Processes | One `api` and one `worker`, built with `npm run build`, with logging at `WARN` |
| Database | PostgreSQL 17 in a container on the same machine |
| Provider | The local disk module, so that no cloud provider adds its own latency |
| Load | `tools/bench.mjs` with `BENCH_FILES=500` and `BENCH_CONCURRENCY=16`: 16 clients sending requests at once |
| Measure | Latency in milliseconds, measured by the client, including the round trip of HTTP; requests per second over each run |

*Latency* is the time from sending a request to receiving the whole answer. *p50*, *p95* and *p99* are percentiles: half of the requests took at most the p50, 95 in 100 at most the p95, 99 in 100 at most the p99. The tail, p95 and p99, shows the slow requests a busy client will meet.

With a cloud provider, every operation that calls it adds that provider's latency. The operations that read only the service's own records, such as listing, reading a file, batches and read grants that redirect, do not call the provider and would stay as measured.

## Requests

| Operation | Per second | p50 (ms) | p95 (ms) | p99 (ms) |
|---|---|---|---|---|
| Create a file, with folder and metadata (`POST …/files`) | 175–206 | 46 | 331 | 449 |
| Upload 64 KiB through the service (`PUT /v1/uploads/{token}`) | 200 | 50 | 252 | 349 |
| List a page of 50 files | 657 | 22 | 50 | 54 |
| Read one file | 2328 | 7 | 9 | 11 |
| Read 100 files in one batch | 725 | 20 | 27 | 28 |
| Redeem a read grant (content streamed from disk) | 409 | 20 | 231 | 233 |
| A call with a service key already checked | 9666 | 1.5 | 2.6 | 4.5 |
| A call with a wrong service key | | 10 | | |

Creating a file writes, in one transaction, the file, its pending upload, its first check in the queue and its event. Its tail latency is PostgreSQL committing 16 such transactions at once on the disk of a laptop.

A service key costs one Argon2id check the first time it is seen, slow on purpose so that keys cannot be guessed quickly. A key that passed is then recognised by its SHA-256 for a minute, which is why a busy client pays 1.5 ms per call and not tens.

## Content through the service

For providers that cannot sign an address (the local disk, WebDAV, a Bunny Storage zone without token authentication), the content goes through the service as a stream. One file of 1 GiB was uploaded and then read with a grant:

| Transfer | Size | Speed | Memory of the process |
|---|---|---|---|
| Upload through the service | 1 GiB | 542 MiB/s | 61 MiB more than its 282 MiB at rest |
| Read with a grant | 1 GiB | 630 MiB/s | The same |

The memory does not grow with the size of the content: the content is passed on as it arrives and never held whole. With providers that sign addresses (S3, Google Cloud Storage, Azure, Bunny), the content does not touch the service at all.

## Synchronisation

A library of 2000 files created outside the service was synchronised by the worker:

| Case | Time | Events published |
|---|---|---|
| First synchronisation, every file adopted | 5.0 s | 4000: `file_created` and `file_available` for each file |
| Second synchronisation, nothing changed | 1.4 s | 1: `library_synchronised` |

Each page of the provider is adopted in one transaction: one insert for the files, one for their attachments and one for their events, with no extra call to the provider. An earlier version adopted one file per transaction and took 40 seconds for the same library.

## What the measurement found

Running the benchmark before the release found two faults, both fixed in 1.0.0:

- Creating files in the same new folder at the same time failed with a violation of a unique constraint: the folder is now inserted so that a second insert of the same folder does nothing.
- The first synchronisation of a large library took 40 seconds; adopting by page brought it to 5 seconds.

## What the figures say

- Reads of the service's own records are fast: one file in 7 ms at the median and 9 ms at p95, a page of 50 in 22 ms, 100 files in one batch in 20 ms.
- Writes are bound by the commits of PostgreSQL: creating a file is the slowest request, and its tail is that of the database.
- Content through the service costs a fixed amount of memory, so a deployment can let large files through without sizing memory for them.
- A synchronisation that finds nothing new is cheap, and one that adopts thousands of files takes seconds, not minutes.

## What they do not say

- They come from one laptop with the database on the same machine, so they include no network latency to the database.
- They use the local disk; they say nothing of the speed of S3, Google Cloud Storage, Azure, WebDAV or Bunny.
- They measure one API process and one worker; they do not show how the service scales with more processes.
- The memory figures are of the API process during the transfer of 1 GiB; the sources give no figure for the worker.
- The sources do not say how the synchronisation was timed, nor on which machine, beyond the library of 2000 files.

## Recommended configuration

The figures support the defaults. The memory of the API process streaming 1 GiB, 343 MiB in all on the laptop of the study, stays under the 512 MiB limit of the Kubernetes base, so the API needs no more memory to let files up to `PROXY_UPLOAD_MAX_BYTES` (5 GiB) through. The one-minute memory of checked keys keeps the cost of Argon2id out of the way of busy clients without any setting. Prefer providers that sign addresses for large content, so that it does not pass through the API at all; see [Deployment and sizing](page:guides/deployment-and-sizing).

## How to repeat it

`tools/bench.mjs` measures a running service. It registers its own library on the local disk module, in the directory `bench-<time>`, and leaves it behind, so run it against a test deployment, never against production.

1. Run one API and one worker of the version to measure, with PostgreSQL, the local disk module turned on and `SERVICE_LOG_LEVEL=WARN`.
2. Create a service key with every scope and `"libraries": "*"`; see [Authentication](page:guides/authentication).
3. Run, from a copy of the repository:

   ```bash
   BENCH_BASE_URL=http://127.0.0.1:3000 BENCH_KEY=fmk_bench.… BENCH_FILES=500 BENCH_CONCURRENCY=16 BENCH_UPLOAD_MIB=1024 node tools/bench.mjs
   ```

| Variable | Default | Meaning |
|---|---|---|
| `BENCH_BASE_URL` | `http://127.0.0.1:3000` | The address of the API |
| `BENCH_KEY` | Required | The service key |
| `BENCH_FILES` | `500` | Files created and uploaded |
| `BENCH_CONCURRENCY` | `16` | Clients at once |
| `BENCH_UPLOAD_MIB` | `256` | Size, in MiB, of the large file streamed up and read back; 1024 for the 1 GiB of this study |

The tool runs, in order: the creation of `BENCH_FILES` files in ten folders, the upload of 64 KiB to each through the service, 200 reads of a page of 50, 1000 reads of one file, 100 batch reads of 100 files, the upload and the read of the large file, the creation and use of 200 grants of one use each, one call with a wrong key and 500 calls with the right one. It prints the results as JSON: for each timed operation the count, the seconds, the rate per second and p50, p95 and p99 in milliseconds; for the large file its size, seconds and MiB/s.

The tool does not read memory or time synchronisations. Read the memory of the API process during the large transfer with the tools of your system, such as `docker stats`. To time a synchronisation, create files directly in the directory of a local library, ask for `POST /v1/libraries/{provider}/{external_id}/sync` and compare `created_at` and `finished_at` of its task.

## A production-sized catalogue

Measured on 16 December 2026 on one workstation, with PostgreSQL 17 and RabbitMQ 4 on four cores of their own and the simulator of Bunny of the tests, never Bunny itself: what the service costs with a catalogue of thousands of Bunny Stream videos, each with its renditions, captions and read grants.

### Synchronising a library that did not change

`tests/integration/sync-cost.spec.ts` (`SYNC_COST_VIDEOS` sets the size of the library) synchronises a Bunny Stream library of videos with three MP4 renditions and two captions each, then synchronises it again unchanged.

| Videos | First synchronisation | Second, before | Second, after |
|---|---|---|---|
| 300 | 0.9 s | 11.1 s, 300 files counted as updated | 0.2 s, none updated |
| 2 000 | 3.3 s | Over 60 s | 0.8 s, none updated |

Before, every file of an unchanged library was written again on every synchronisation: its renditions and the data of its provider were compared, as JSON text, with what PostgreSQL returned, and `jsonb` keeps the keys of an object in its own order. They are compared by content now. The second synchronisation publishes only `library_synchronised`, so a catalogue that did not change is never announced again.

### Content through the service

`tests/integration/stream-cost.spec.ts` (`STREAM_COST_MIB`, `STREAM_COST_STREAMS`) reads a file of the local disk through read grants, half of them whole and half a range of its middle half, all at once, on a listening server.

| File | Reads at once | Bytes read | Speed | Memory of the process |
|---|---|---|---|---|
| 1 GiB | 16 (8 whole, 8 ranges of 512 MiB) | 12 GiB | 310 MiB/s in all | 84 MiB more than its 223 MiB at rest |

The content is passed on as it arrives; no read holds a file or a range in memory.

### The statements of the database

`tools/bench-database.mjs` seeds a library of 2 000 or 50 000 files with their renditions, three captions and two read grants each, 300 000 jobs, 200 000 messages in the outbox, 150 000 in the inbox and the marks of deleted files, and times every hot statement with `EXPLAIN (ANALYZE, BUFFERS)`. With 50 000 files:

| Statement | ms |
|---|---|
| First page of files, page 100, a cursor in the middle | 0.2, 2.2, 5.3 |
| Count of the files of a library | 3.6 |
| Files of a folder, of a status (with their counts) | 0.7, 0.6 (0.3, 0.6) |
| Search anywhere in the name with `pg_trgm` (page, count) | 0.5, 20 |
| Search at the start of the name | 3.7 |
| One file by uuid; one grant by its token; counting a use | 0.14, 0.14, 0.15 |
| Removing one file, with its grants, uploads and attachments | 14.2 before, 0.7 after |
| Stamping a page of 1 000 files of a synchronisation | 65 |
| Counting the files a synchronisation did not list | 19 |
| Claiming the jobs of every kind; claiming a batch of the outbox | 7.8, 6.3 |
| Retention of grants, finished jobs, messages, received messages (5 000 rows) | 16, 44, 37, 30 |

Removing a file read every read grant, since `access_grant` had no index on `file_id`; it has one now, and so has `upload`. The retention reads whole tables once an hour; an index for each would cost a write on every message to save that, so none was added.

### The bus and the queue

The outbox claims a batch of messages in one statement and writes the publications confirmed together in one more, instead of two statements per message; the metric events of the bus are written in batches; a worker claims every kind of work in one statement and writes back the jobs that ended together; and the publisher no longer reconnects to the broker for a message nobody listens to, which before closed its connection and failed every publication in flight, once per message of a catalogue announced whole.

### How to repeat it

1. A PostgreSQL database of your own, never that of a deployment, with the migrations: `DATABASE_URL=<database> npx prisma migrate deploy`.
2. `BENCH_DATABASE_URL=<database> BENCH_FILES=50000 node tools/bench-database.mjs`. The database is emptied, so its name must contain `bench`.
3. With the containers of `tests/compose.yaml`: `SYNC_COST_VIDEOS=2000 npx vitest run tests/integration/sync-cost.spec.ts --silent=false` and `STREAM_COST_MIB=1024 STREAM_COST_STREAMS=16 npx vitest run tests/integration/stream-cost.spec.ts --silent=false --testTimeout 600000`.

### The worker, the pool and the queue tables

Measured on 16 December 2026 in the same way: `jit=off` on every connection, the claim of every kind updating its rows by an array of ids, kinds found empty skipped for a second unless a job that feeds them ends, a single result written without a transaction, the operations counting only open jobs and the bus figures of the namespace, and autovacuum thresholds for the busiest tables.

| Statement, 50 000 files and 300 000 jobs | Before (ms) | After (ms) |
|---|---|---|
| Claim of every kind | 11.3 (joined to the picked set) | 8.9 (by an array of ids) |
| Queue counts of the operations | 32 | 5.2 |

PostgreSQL did not compile any of these statements here (they take the same with JIT on or off); `jit=off` keeps it from compiling one whose estimate grows with the tables.
