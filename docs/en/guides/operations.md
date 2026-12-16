---
title: Operations
summary: How to tell that the service is healthy, how to read the queue, the metrics, the logs, the audit log and the log of provider calls, what is deleted and when, what to watch and which alerts to raise.
order: 130
---

This guide is for whoever runs the service. Everything here is read through the API with `operations:read`, from the logs of the processes, or from the database.

## Health

| Route | Answers | Use it for |
|---|---|---|
| `GET /health/live` | `200 { "status": "ok" }` while the process runs | Liveness: restart the API when it fails |
| `GET /health/ready` | `200 { "status": "ok", "checks": { "database": "ok" } }`, or `503 { "status": "unavailable", "checks": { "database": "unavailable" } }` | Readiness: send traffic only when it answers `200` |

Both need no credential, and only the API has them. The worker, the publisher and the subscriber have no HTTP server: watch them through their logs, the queue and the outbox. A process that cannot reach the database at start tries five times, waiting up to four seconds, and then stops.

## The queue

```bash
curl -H "authorization: Bearer fmk_ops.…" https://files.example.org/v1/operations/queue
```

```json
{
  "types": [
    { "type": "PROVIDER_NOTIFICATION", "pending": 4, "processing": 2, "retrying": 0, "failed": 0, "oldest_pending_seconds": 3 },
    { "type": "UPLOAD_VERIFICATION", "pending": 1, "processing": 0, "retrying": 0, "failed": 0, "oldest_pending_seconds": 45 }
  ]
}
```

| Field | Meaning |
|---|---|
| `type` | The kind of job; see [Tasks and jobs](page:concepts/tasks-and-jobs) |
| `pending` | Waiting, due now or later |
| `processing` | Held by a worker now |
| `retrying` | Failed at least once and waiting for another attempt |
| `failed` | Ended `FAILED` and not yet deleted by retention |
| `oldest_pending_seconds` | How long the oldest pending job has been due; `0` when every pending job is due in the future |

A type appears once it has jobs in the table. Upload checks are `pending` most of the time, because they wait between checks; a large `pending` count of `UPLOAD_VERIFICATION` with a small `oldest_pending_seconds` is normal.

## Metrics

```bash
curl -H "authorization: Bearer fmk_ops.…" https://files.example.org/v1/operations/metrics
```

```json
{
  "messaging": { "window_seconds": 3600, "published": 1840, "consumed": 1795, "retried": 3, "dead_lettered": 0, "reconnections": 0 },
  "queue": { "pending": 5, "processing": 3, "failed": 0 },
  "provider_calls": [{ "provider": "bunny-stream", "total": 2310, "failed": 4, "average_ms": 182 }],
  "grants": { "created": 312, "redeemed": 498, "refused": 2 },
  "dropped": { "audit_lines": 0, "provider_call_rows": 0 }
}
```

| Block | What it counts, over the last hour |
|---|---|
| `messaging` | Records of the messaging library written by the publisher and the subscriber: messages published, orders consumed, retried, sent to the dead queue, reconnections. Empty when `RESILIENTMQ_METRICS_ENABLED=false` |
| `queue` | Jobs pending, processing and failed now, across every type |
| `provider_calls` | Calls to each provider module, failed ones and their average duration in milliseconds, from the log of provider calls |
| `grants` | Read grants created in the last hour and the uses of those grants, and the redemptions refused in the last hour because a grant had expired, was revoked or had no uses left, counted from the audit log |
| `dropped` | Not over the last hour: the audit lines and rows of the log of provider calls that the process answering could not write and dropped since it started. Both are written in batches on a best-effort basis, and a failed write never fails the call it records; a number above zero means the database refused writes |

With `Accept: text/plain` the same figures come in the text format of Prometheus, a monitoring system:

```text
file_manager_messages_published_last_hour 1840
file_manager_messages_consumed_last_hour 1795
file_manager_messages_retried_last_hour 3
file_manager_messages_dead_lettered_last_hour 0
file_manager_messages_reconnections_last_hour 0
file_manager_queue_pending 5
file_manager_queue_processing 3
file_manager_queue_failed 0
file_manager_provider_calls_last_hour{provider="bunny-stream"} 2310
file_manager_provider_calls_failed_last_hour{provider="bunny-stream"} 4
file_manager_provider_call_average_ms{provider="bunny-stream"} 182
file_manager_grants_created_last_hour 312
file_manager_grants_redeemed_last_hour 498
file_manager_grants_refused_last_hour 2
file_manager_audit_lines_dropped_total 0
file_manager_provider_call_rows_dropped_total 0
```

The route needs a credential with `operations:read`; configure your scraper to send it.

## Logs

Every process writes to its standard output. `SERVICE_LOG_LEVEL` sets how much: `INFO` by default in production, `DEBUG` elsewhere.

| Process | Lines to know |
|---|---|
| All | `The <runtime> environment is not usable:` followed by every problem, when a variable is missing or wrong; `Database unreachable, retrying in <ms>ms (<n>/5)` |
| `api` | `Listening on port 3000`; `Loaded <n> service keys`; `The keys file could not be read; the previous keys stay: <reason>`; `Loaded the extension <name>`; every `5xx` with its route and stack |
| `worker` | `Started, polling from 500ms up to 5000ms`; one line per job: `<TYPE> #<id> — <result> in <s>s · <n> running · <m> left`; the reason of every job that fails or is retried; `Recovered <n> process(es) whose lease had expired`; on stop, `Received SIGTERM, finishing the work in flight` and `Returned <n> unfinished process(es) to the queue` |
| `publisher` | `Publishing to <host> on the exchange <exchange>` |
| `subscriber` | `Taking orders from <queue> on the exchange <exchange>`; `Ignored the order <type> <id>: <problem>`; `Refused the order <type> <id>: <problem>` for an attachment that does not validate; `Rejected the message <type> <id>: <reason>` for a signature or sealed field that does not pass |

Skipped jobs are logged at `DEBUG` only, with their reason.

## Audit

`operations.audit_log` holds a line for every change, every refusal of the API, every order and every use of a read grant, without content or credentials:

| Column | Meaning |
|---|---|
| `subject` | Who: `key:<id>`, `token:<sub>`, `order:<requester or key>`, `grant` for a use of a read grant, `provider:<module>` for a notice, `anonymous` for a call without a valid credential |
| `action` | What: `create_file`, `update_file`, `delete_file`, `batch_update_files`, `batch_delete_files`, `register_library`, `update_library`, `remove_library`, `set_credentials`, `sync_library`, `create_folder`, `delete_folder`, `put_attachment`, `put_attachments`, `delete_attachment`, `create_grant`, `revoke_grant`, `redeem_grant`, `receive_notice`, or the method and route of a refused call |
| `target`, `target_uuid` | The library, file, grant or attachment it was about |
| `result` | `ok`, `unauthorized`, `forbidden`, `grant_expired`, `grant_revoked`, `grant_exhausted`, or the `reason_code` of a refused order |

Lines are written in batches, every second or every 100 lines. They are kept `RETENTION_AUDIT_DAYS` (365 days).

## Calls to providers

`operations.provider_call` holds one row per attempt of every call to a provider: `provider` and `operation` (such as `s3` and `head_object`), `status` (`completed` or `failed`) and `details` with the library, what it was about, the attempt, `durationMs` and, for a failure, a short description, whether it was passing and the status the provider answered. It is where to look when the API answers `502 provider_error`. Rows are kept `RETENTION_PROVIDER_CALL_DAYS` (30 days).

## What is kept and for how long

The worker deletes, once every `RETENTION_INTERVAL_MS` (one hour), what has passed its retention, in batches of 5000 rows:

| Data | Variable | Default | Counted from |
|---|---|---|---|
| Jobs completed, canceled or skipped | `RETENTION_FINISHED_JOB_DAYS` | 7 days | Their last change |
| Jobs failed | `RETENTION_FAILED_JOB_DAYS` | 30 days | Their last change |
| Calls to providers | `RETENTION_PROVIDER_CALL_DAYS` | 30 days | The call |
| Audit lines | `RETENTION_AUDIT_DAYS` | 365 days | The line |
| Events published | `RETENTION_MESSAGE_DAYS` | 7 days | When they were written; only published ones |
| Orders received and already handled, in the inbox | `RETENTION_MESSAGE_DAYS` | 7 days | When they were received |
| Metrics of the messaging library | `RETENTION_METRIC_DAYS` | 30 days | The record |
| Marks of deleted files | `RETENTION_DELETED_RECORD_DAYS` | 30 days | The deletion |
| Tasks | `RETENTION_TASK_DAYS` | 30 days | Their end |
| Read grants | `RETENTION_GRANT_DAYS` | 7 days | Their revocation, or their expiry |
| Pending uploads | None | | Their expiry |

Libraries, files, folders and attachments are kept until they are removed.

## What to watch

| Signal | Where | Meaning |
|---|---|---|
| `/health/ready` not `200` | The API | The database does not answer |
| `failed` growing for a type | `GET /v1/operations/queue` | Jobs end `FAILED`; each one also published `notification_generated` |
| `retrying` stays high | The queue | A provider fails over and over; see `provider_calls` and the log of provider calls |
| `oldest_pending_seconds` grows for `PROVIDER_NOTIFICATION`, `ISSUE_READ_GRANT` or `STORE_ATTACHMENT` | The queue | No worker runs, or the worker cannot keep up |
| `failed` grows in `provider_calls` | Metrics | A provider refuses or does not answer |
| Events pending in `resilientmq.outbox_events` | The database | The publisher does not run, or cannot reach RabbitMQ |
| Messages in `ORDER_DEAD_LETTER_QUEUE` (`<ORDER_QUEUE>.dead` by default) | RabbitMQ | Orders that could not be stored after `ORDER_MAX_ATTEMPTS` |
| `Rejected the message` or `Ignored the order` | Subscriber log | A requester sends orders that are unsigned, wrongly signed or not following the contract |
| `401` and `403` rows in the audit log | The database | Wrong keys, or attempts to guess them |

### Alerts to raise

- `/health/ready` failing for more than a minute.
- Any `notification_generated` event, routed to the people who run the service.
- The worker, publisher or subscriber not running.
- Messages in the dead queue of the orders.
- `provider_calls.failed` above a share of `total` you choose.

## The dead queue

An order that could not be stored after `ORDER_MAX_ATTEMPTS` deliveries lands in `ORDER_DEAD_LETTER_QUEUE` (`file-manager.orders.dead` by default). That happens when the database did not answer while the subscriber stored it. Once the cause is fixed, move the messages back to `ORDER_QUEUE` with the tools of RabbitMQ; the inbox makes a repeated order do nothing twice. Orders that do not follow their schema, or fail the checks of signatures, never go there: they are acknowledged and logged.
