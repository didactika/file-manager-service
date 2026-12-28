---
id: UC-013
name: editFile
title: Change a file
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-005, RF-015
entryPoints: "PATCH /v1/files/:uuid, POST /v1/files/batch/update, GET /v1/tasks/:uuid, BATCH_UPDATE"
includes: 
extends: 
---

# UC-013 Change a file

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/editFile/README.md) | [Design](../../../design/use-cases/editFile/README.md) | [Implementation](../../../implementation/use-cases/editFile/README.md) | [Tests](../../../implementation/use-cases/editFile/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Application |
| Package | Files |
| Goal | Change the name, folder or metadata of a file, or of many in one call. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-005, RF-015 |
| Domain entities | File, Folder, Library, Task, Job, Event |

## Context

An application renames files, moves them between folders and describes them with metadata. Changes of thousands of files must not block a call, so they become a task that runs in the background.

## Preconditions

- The application holds `files:write` and may see the libraries involved.

## Postconditions

- Success: each real change is saved with `file_updated` carrying only what changed.
- Failure: a refused request changes nothing.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Changes the name, folder or metadata of a file (`PATCH /v1/files/{uuid}`). | Finds the file and keeps only what differs. |
| 2 |  | In one transaction creates the folder when it is new, saves the file and writes `file_updated` with the changed fields only. |
| 3 |  | Writes the action in the audit log and answers `200` with the file. |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 1 | Changes of up to 10,000 files in one call (`POST /v1/files/batch/update`), at most 100. | Changes them in one transaction and answers `200` with the result of each item, `updated` or `not_found`. | End |
| A2 | 1 | The batch holds more than 100 files. | Creates a `batch_update` task, queues `BATCH_UPDATE` and answers `202` with the task. | Step of A3 |
| A3 | A2 | The worker runs the task. | Checks the access of whoever asked again, runs chunks of 100, moves the counters and closes the task `completed` with `clean` or `partial`; `GET /v1/tasks/{uuid}` shows how far it went. | End |
| A4 | A3 | The key of the requester no longer works, or no longer holds `files:write`. | Closes the task `failed` with `requester_revoked` or `scope_missing`. | End |
| A5 | 1 | Nothing really changes. | Saves nothing and writes no event. | Step 3 |
| A6 | 1 | The file does not exist or may not be seen, or was deleted. | Answers `404`, or `410 file_deleted`. | End |

## Business rules

| ID | Rule |
| --- | --- |
| RN-002 | A library an identity may not see answers as if it did not exist. |
| RN-006 | `file_updated` carries only what really changed. |
| RN-007 | Batches of up to 100 run in the call; up to 10,000 become a task. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
