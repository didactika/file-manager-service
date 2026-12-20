---
title: Tasks and jobs
summary: The background work of the service, the tasks a client follows and the jobs the worker runs, how they are claimed, how many run at once, how calls to providers and jobs are retried, and what happens when a provider fails or a worker stops.
order: 60
---

Some work does not fit inside an HTTP call: checking for hours whether the content of a file arrived, synchronising a library of thousands of files, deleting 5,000 files, answering an order from the bus. The service does that work in the background. Two words name it:

- a *task* is what a client follows: one long piece of work it asked for, with a `uuid`, a status and counters, read with `GET /v1/tasks/{uuid}`;
- a *job* is one unit of work in the queue, run by a `worker`. A task is carried out by one or more jobs; most jobs belong to no task.

## Tasks

| `kind` | Started by | Done by |
|---|---|---|
| `library_sync` | `POST /v1/libraries/{provider}/{external_id}/sync` | One `LIBRARY_SYNC` job, then one `LIBRARY_SYNC_PAGE` job per page of the provider |
| `batch_update` | `POST /v1/files/batch/update` with more than 100 files | One `BATCH_UPDATE` job, in chunks of 100 |
| `batch_delete` | `POST /v1/files/batch/delete` with more than 100 uuids | One `BATCH_DELETE` job, in chunks of 100 |

The call that starts a task answers `202 Accepted` with the task:

```json
{
  "uuid": "84655405-73b4-40cc-8774-c8105ffd94ce",
  "kind": "library_sync",
  "status": "queued",
  "progress": { "total": null, "done": 0, "failed": 0 },
  "result": null,
  "created_at": "2026-12-11T08:30:00.000Z",
  "finished_at": null
}
```

| `status` | Meaning |
|---|---|
| `queued` | Waiting for a worker |
| `running` | A worker has started it |
| `completed` | It ended; `outcome` says how: `clean` (everything done), `partial` (some items not done, `result` says which) or `withheld` (a synchronisation held its removals back); `result` holds its summary |
| `failed` | It stopped; `failure_reason` says why: `retries_exhausted` (its job ran out of attempts), `library_removed`, `requester_revoked` (the key that asked for a batch no longer works) or `scope_missing` (it no longer holds the scope the batch needs) |
| `cancelled` | It was stopped before it ran, by a later decision |

`progress.total` is the number of items when it is known in advance (a batch), and `null` for a synchronisation. `done` and `failed` grow as the work goes, part by part (a page, a chunk of 100): a part done twice, because its job was tried again, counts once and is not done again. For a synchronisation, `result` holds `created`, `updated` and `deleted`; for a batch, the count of each outcome (`updated`, `deleted`, `not_found`, `rejected`). Every time of a task (`created_at`, `started_at`, `finished_at`) is the database's.

A batch keeps the scopes and libraries of whoever asked for it, and runs with them, not with every scope: `files:write` to change, `files:delete` to delete. When it runs, the worker reads the keys file again: a key removed, disabled or expired fails the task, and the batch keeps only the libraries the key still has. A batch asked for with a token runs with the access the token had.

A task can be read by the identity that started it, or by any identity that sees every library, with `files:read`. A second synchronisation of a library asked for while one is `queued` or `running` answers with the one already there. Tasks are kept `RETENTION_TASK_DAYS` (30 days) after they end.

## Jobs

| Job | What it does | At once per worker, with `WORKER_CONCURRENCY=8` |
|---|---|---|
| `PROVIDER_NOTIFICATION` | Reads the state of the file a provider notice names, and applies it | 40% of `WORKER_CONCURRENCY`: 3 |
| `UPLOAD_VERIFICATION` | Checks whether the content of a new file arrived | 30%: 2 |
| `LIBRARY_SYNC` | Starts a synchronisation: marks its task `running` and queues the first page | 1 |
| `LIBRARY_SYNC_PAGE` | One page of a synchronisation, of the largest size the provider lists; queues the next one | 20%: 2 |
| `BATCH_UPDATE`, `BATCH_DELETE` | A large batch, in chunks of 100 | 1 each |
| `ISSUE_READ_GRANT` | Answers the order `issue_read_grant` | 20%: 2 |
| `STORE_ATTACHMENT` | Answers the order `store_attachment` | 20%: 2 |
| `READ_ATTACHMENT` | Answers the order `read_attachment` | 20%: 2 |
| `REVOKE_READ_GRANT` | Answers the order `revoke_read_grant` | 10%: 1 |
| `PROVIDER_ORPHAN_CLEANUP` | Removes what a provider reserved for a file whose creation never finished; queued as soon as the provider reserves, due ten minutes later, and cancelled when the file is finished | 10%: 1 |
| `PROVIDER_OBJECT_DELETION` | Removes at its provider the content of a file deleted here when the provider failed to remove it at once; due five minutes after the deletion, cancelled when the removal in the call works, tried again until the provider confirms | 10%: 1 |
| `RETENTION_CLEANUP` | Deletes one kind of old record, in batches of 5,000 rows | 1 |

Each share is rounded and is at least 1. A worker fills each kind up to its own number and tops it up as soon as one finishes, so heavy work of one kind never holds back the light work of another.

### How jobs are claimed

The queue is the table `operations.process_queue` of PostgreSQL. A worker claims due jobs in one statement that skips rows another worker holds, so several workers never take the same job. Jobs are claimed by *priority*, then by the moment they became due: the jobs of orders have priority 50, every other job 100, and lower goes first, because a service waits for the answer of an order.

A claimed job is held under a *lease* that the worker renews while it runs. If a worker dies, its leases stop being renewed and, five minutes later, another worker takes the jobs back. A worker that is asked to stop gives the jobs in flight ten seconds to finish and hands the rest back to the queue.

The same work is never queued twice while it is unfinished: one check per file, one notice job per file of a library, one job per order message, one start per synchronisation, one job per page.

When the queue is empty, a worker waits `WORKER_POLL_MIN_MS` (0.5 seconds) before looking again, doubling the wait each time it finds nothing, up to `WORKER_POLL_MAX_MS` (5 seconds). While idle it also queues the retention jobs once every `RETENTION_INTERVAL_MS` (one hour).

## How a job ends

| Outcome | When | Attempt spent? | What follows |
|---|---|---|---|
| Completed | The work is done, or there was nothing to do | Yes | The job is kept `RETENTION_FINISHED_JOB_DAYS` |
| Skipped | The work no longer makes sense: the file or library was removed | No | Kept like a completed one; the reason is in its details |
| Not yet | An upload check found the content still missing or still prepared, or an order for a grant found its file not available yet | No | The job comes back at its own rhythm; an upload check and an order wait as long as `UPLOAD_VERIFICATION_MAX_HOURS` and an hour more, any other job six hours, then it fails |
| Retry | A call to a provider failed after its own retries, an attachment kept changing while it was written, or any other error | Yes | The job comes back after a random wait: up to 2 seconds after the first attempt, up to 4 after the second, up to 8 after the third, doubling each time |
| Failed | The attempt that reaches `WORKER_MAX_ATTEMPTS` (10 by default) failed | Yes | The job ends `FAILED` |

With the default of ten attempts, the waits between them go up to 2, 4, 8 … 512 seconds, about 17 minutes in all at most, so a job rides out a provider that restarts or is updated.

When a job ends `FAILED`, in the same transaction:

- `notification_generated` is published, with the type of the job, the `uuid` of its file or task when it has one, `reason_code: retries_exhausted` and the number of attempts;
- its task, if any, closes `failed` with `failure_reason: retries_exhausted`;
- the job of an order publishes the answer `read_grant_refused`, `attachment_refused`, `attachment_read_refused` or `read_grant_revocation_refused` with `retries_exhausted` (retryable), unless the order was already answered, so its requester does not wait for ever.

## Calls to providers

Every call to a provider, from the `api` or the `worker`, goes through one place that:

- lets at most `PROVIDER_MAX_CONCURRENCY` calls (8) run at once per provider module in each process; the others wait their turn;
- gives up a call about something (a state, a listing, a deletion) after `PROVIDER_TIMEOUT_MS` (30 seconds), in every module; the transfers of content are stopped instead when no byte moves either way for `PROVIDER_IDLE_TIMEOUT_MS` (two minutes), while they send and while their answer is read. The `s3`, `gcs` and `azure-blob` modules call through the client libraries of their providers, with the retries of those libraries turned off; their transfers are watched byte by byte by the service, which destroys a stream that stops moving and aborts its request;
- stops every call a job of the worker makes once the job has run `JOB_MAX_RUNTIME_MS` (15 minutes), whatever its kind: the run counts as a failed attempt and the job is tried again;
- tries a call that failed with a passing error again, up to `PROVIDER_MAX_ATTEMPTS` (4) attempts in all, with a random wait around 0.25, 0.5, 1 … seconds, and at least one second after a `429`;
- never tries a write of content again, because its stream cannot be sent twice;
- writes each attempt to `operations.provider_call`: the module and operation, the library, what it was about, the result, the duration and, for a failure, a short description and the status of the provider.

| Failure | Passing? |
|---|---|
| Timeout, connection reset, refused or not resolved | Yes |
| `408`, `425`, `429`, `5xx` | Yes |
| Any other `4xx` | No |

A call that still fails becomes, in the API, `503 provider_unavailable` with `Retry-After` when the failure is passing, and `502 provider_error` otherwise, never with the provider's own message, which may hold addresses or identifiers; a job spends an attempt and tries again later.

## When a provider fails

| What happens | Effect |
|---|---|
| The provider is slow or down for a moment | Calls are tried again; the API answers `503` only when every attempt failed. Jobs retry over the following minutes |
| The provider is down for long | API calls that need it answer `503 provider_unavailable`; reads of the service's own records go on. Jobs spend their attempts and end `FAILED` with `notification_generated` |
| The provider refuses the credentials | Each call answers `502 provider_error`; the log of provider calls shows the status. Set the credentials again |
| The provider lost a file that was available | The next refresh, notice or synchronisation removes it and publishes `file_deleted` |
| Bunny Stream fails to encode a video | The file becomes `failed` (`provider_processing_failed`) and `file_failed` is published. Encode it again at Bunny: the next notice, refresh or synchronisation makes it `available` |
| A transfer of content stalls | It is aborted after `PROVIDER_IDLE_TIMEOUT_MS` without a byte, whatever the module; an upload through the service can be sent again |
| The provider fails while a file is deleted | The file is deleted here all the same; a `PROVIDER_OBJECT_DELETION` job removes its content later, and raises `notification_generated` if the provider never does |
| A process stops between the reservation at the provider and the finished file | A `PROVIDER_ORPHAN_CLEANUP` job removes what the provider reserved ten minutes later; the check of the upload removes the unfinished record |
