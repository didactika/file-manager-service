# Performance

Figures measured on version 1.0.0, so that a deployment knows what to expect and a
change can be compared against them. Repeat them with `tools/bench.mjs` against a test
deployment.

## How they were measured

- One `api` process and one `worker` process built with `npm run build`, on one machine
  (Windows 11, Node.js 24, a laptop CPU), with PostgreSQL 17 in a container on the same
  machine and the local disk provider. Logging at `WARN`.
- `BENCH_FILES=500 BENCH_CONCURRENCY=16 node tools/bench.mjs`: 16 clients at once.
- Latencies in milliseconds, measured by the client, including the HTTP round trip.

The local disk provider measures the service itself. With a cloud provider, every
operation that calls it adds the latency of that provider; operations that only read
the service's own records (listing, reading a file, batches, grants that redirect) do
not.

## Requests

| Operation | Per second | p50 | p95 | p99 |
|---|---|---|---|---|
| Create a file, with folder and metadata (`POST …/files`) | 175–206 | 46 | 331 | 449 |
| Upload 64 KiB through the service (`PUT /v1/uploads/{token}`) | 200 | 50 | 252 | 349 |
| List a page of 50 files | 657 | 22 | 50 | 54 |
| Read one file | 2328 | 7 | 9 | 11 |
| Read 100 files in one batch | 725 | 20 | 27 | 28 |
| Redeem a read grant (content streamed from disk) | 409 | 20 | 231 | 233 |
| A call with a service key already checked | 9666 | 1.5 | 2.6 | 4.5 |
| A call with a wrong service key | | 10 | | |

Creating a file writes the file, its upload, its first check in the queue and its fact
in one transaction; the tail latency is PostgreSQL committing 16 of those at once on a
laptop disk.

A service key costs one Argon2id check, on purpose slow, the first time it is seen; a key
that passed is then recognised by its SHA-256 for a minute, which is why a busy client
pays 1.5 ms and not tens.

## Content through the service

For providers that cannot sign an address (local disk, WebDAV, a Bunny Storage zone
without token authentication) the content goes through the service as a stream.

| Transfer | Size | Speed | Memory of the process |
|---|---|---|---|
| Upload through the service | 1 GiB | 542 MiB/s | +61 MiB over its 282 MiB at rest |
| Read with a grant | 1 GiB | 630 MiB/s | same |

The memory does not grow with the size of the content: it is passed on as it arrives
and never held whole. With providers that sign addresses (S3, GCS, Azure, Bunny), the
content does not touch the service at all.

## Synchronisation

A library of 2000 files created outside the service, synchronised by the worker:

| Case | Time | Facts published |
|---|---|---|
| First synchronisation, every file adopted | 5.0 s | 4000 (`file_created` and `file_available` per file) |
| Second synchronisation, nothing changed | 1.4 s | 1 (`library_synchronised`) |

Each page of the provider is adopted in one transaction: one insert for the files, one
for their attachments and one for their facts, with no extra call to the provider. An
earlier version adopted one file per transaction and took 40 s for the same library.

## What the measures found

Running the benchmark before the release found two faults, both fixed in 1.0.0:

- Creating files in the same new folder at the same time failed with a unique
  violation: the folder is now inserted with `ON CONFLICT DO NOTHING`.
- The first synchronisation of a large library took 40 s; adopting by page brought it
  to 5 s.
