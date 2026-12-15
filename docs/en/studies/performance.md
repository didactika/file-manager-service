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
