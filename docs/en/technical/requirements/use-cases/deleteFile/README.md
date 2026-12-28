---
id: UC-015
name: deleteFile
title: Delete files
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-005, RF-015
entryPoints: "DELETE /v1/files/:uuid, POST /v1/files/batch/delete, GET /v1/tasks/:uuid, BATCH_DELETE, PROVIDER_OBJECT_DELETION"
includes: 
extends: 
---

# UC-015 Delete files

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/deleteFile/README.md) | [Design](../../../design/use-cases/deleteFile/README.md) | [Implementation](../../../implementation/use-cases/deleteFile/README.md) | [Tests](../../../implementation/use-cases/deleteFile/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Application |
| Package | Files |
| Goal | Delete one file, or many in one call, here and at the provider. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-005, RF-015 |
| Domain entities | File, Library, Task, Job, DeletionMark, Event |

## Context

An application deletes what it no longer needs. The record goes first, so the file stops existing for everyone at once; its content is removed at the provider right after, and a job makes sure of it when that fails.

## Preconditions

- The application holds `files:delete` and may see the libraries involved.

## Postconditions

- Success: each deleted file is gone here, with a deletion mark and `file_deleted`, and its content is removed at the provider, at once or by its job.
- Failure: a refused request deletes nothing.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Deletes a file (`DELETE /v1/files/{uuid}`). | In one transaction deletes the record, with its attachments, uploads and grants, leaves the deletion mark, writes `file_deleted` and queues `PROVIDER_OBJECT_DELETION`, due five minutes later. |
| 2 |  | Removes the content at the provider at once and cancels the job. |
| 3 |  | Writes the action in the audit log and answers `204`. |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 2 | The provider cannot remove it now, or the process stops first. | Answers `204` all the same; the job removes it later and tries again until the provider confirms. | End |
| A2 | 1 | Up to 10,000 files in one call (`POST /v1/files/batch/delete`), at most 100. | Deletes them, library by library, and answers `200` with the result of each, `deleted` or `not_found`. | End |
| A3 | 1 | The batch holds more than 100 files. | Creates a `batch_delete` task, queues `BATCH_DELETE` and answers `202` with the task; the worker runs it in chunks of 100, after checking again that the requester holds `files:delete`, and `GET /v1/tasks/{uuid}` shows how far it went. | End |
| A4 | 1 | The file does not exist or may not be seen. | Answers `404`, or `not_found` for that item of a batch. | End |
| A5 | 1 | The file was already deleted, also by a call that runs at the same time. | Answers `410 file_deleted` and publishes nothing. | End |

## Business rules

| ID | Rule |
| --- | --- |
| RN-002 | A library an identity may not see answers as if it did not exist. |
| RN-007 | Batches of up to 100 run in the call; up to 10,000 become a task. |
| RN-012 | A deleted file leaves a mark that keeps it from coming back. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
