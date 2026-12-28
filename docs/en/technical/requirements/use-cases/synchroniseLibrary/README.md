---
id: UC-007
name: synchroniseLibrary
title: Synchronise a library
actor: Operator
package: Libraries
status: draft
origin: code
sourceOfTruth: code
requirement: RF-010
entryPoints: "POST /v1/libraries/:provider/:external_id/sync, GET /v1/tasks/:uuid, LIBRARY_SYNC, LIBRARY_SYNC_PAGE"
includes: 
extends: 
---

# UC-007 Synchronise a library

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/synchroniseLibrary/README.md) | [Design](../../../design/use-cases/synchroniseLibrary/README.md) | [Implementation](../../../implementation/use-cases/synchroniseLibrary/README.md) | [Tests](../../../implementation/use-cases/synchroniseLibrary/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Operator |
| Package | Libraries |
| Goal | Bring the records of a library in line with what its provider holds, including files created outside the service. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-010 |
| Domain entities | Library, File, Attachment, Task, Job, DeletionMark, Event |

## Context

A library may already hold files when it is registered, and files can be added or removed at the provider by other means. A synchronisation reads the provider page by page and brings the records of the service in line, publishing a fact only for what really differed. It runs when the operator asks for it and, when `LIBRARY_SYNC_INTERVAL_MINUTES` is over `0`, on that interval.

## Preconditions

- The operator holds `libraries:admin` and may see the library.
- The provider module offers `listing`.

## Postconditions

- Success: files the service did not know are adopted, known ones are brought in line, available files the provider no longer has are removed; the task ends `completed` with the counts created, updated and deleted, and `library_synchronised` is written.
- Failure: the task ends `failed` with the reason; what earlier pages applied stays applied.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Asks for a synchronisation of a library (`POST /v1/libraries/{provider}/{external_id}/sync`). | Requires the capability `listing`; creates a `library_sync` task and queues `LIBRARY_SYNC` in one transaction, and answers `202` with the task. |
| 2 |  | The worker marks the task `running` and queues the first page, with the time the synchronisation started. |
| 3 |  | For each page, of the largest size the provider lists, brings known files in line through the file state keeper and records the attachments it did not know. |
| 4 |  | Adopts the files it did not know, in one transaction per page with one `file_imported` each; moves the counters and queues the next page. |
| 5 |  | After the last page, removes in batches of 500 the `available` files created before the start that no page listed, each with its deletion mark and `file_deleted`. |
| 6 |  | Closes the task with the counts and writes `library_synchronised` in one transaction. |
| 7 | Follows the task (`GET /v1/tasks/{uuid}`). | Answers its status, counters and result. |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 1 | A synchronisation of the library is queued or running. | Answers `202` with that task instead of starting another one. | End |
| A2 | 1 | The module cannot list. | Answers `501 not_supported`. | End |
| A3 | 4 | A listed file has a deletion mark. | Does not adopt it. | Step 4 |
| A4 | 5 | A file that is not `available` is not listed. | Keeps it: its content may still be arriving. | Step 6 |
| A5 | 2, 3 | The library was removed meanwhile. | Closes the task `failed` with the reason and skips the job. | End |
| A6 | 3 | A page keeps failing until `WORKER_MAX_ATTEMPTS`. | The job ends `FAILED`, `notification_generated` is written and the task is closed `failed` with `retries_exhausted`. | End |
| A7 | 3 | The provider now has ready a file it had given up preparing. | Makes it `available` and publishes `file_available`. | Step 4 |
| A8 | 1 | `LIBRARY_SYNC_INTERVAL_MINUTES` is over `0` and the library is due. | The worker starts the synchronisation itself, as `scheduler`. | Step 2 |
| A9 | 5 | The provider lists nothing, or the files left out are more than `LIBRARY_SYNC_MAX_DELETE_PERCENT` of the library. | Withholds the removals, writes `notification_generated` and closes the task `completed` with the outcome `withheld`. | Step 6 |

## Business rules

| ID | Rule |
| --- | --- |
| RN-004 | A file becomes `available` when the provider says its content is ready, also when it had given up preparing it. |
| RN-006 | Only real differences publish facts. |
| RN-012 | A file deleted through the service is not brought back while its mark is kept. |
| RN-013 | A synchronisation removes, at its end, only `available` files created before it started that the provider did not list. |
| RN-014 | One synchronisation at a time per library. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
