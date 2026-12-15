---
id: UC-003
name: manageFiles
title: Find, change and delete files
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-005, RF-006
includes: 
extends: 
---

# UC-003 Find, change and delete files

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/manageFiles/README.md) | [Design](../../../design/use-cases/manageFiles/README.md) | [Implementation](../../../implementation/use-cases/manageFiles/README.md) | [Tests](../../../implementation/use-cases/manageFiles/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Application |
| Package | Files |
| Goal | Find the files of a library, change their description, put them in folders and delete them, one by one or in batches. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-005, RF-006 |
| Domain entities | File, Folder, Library, Task, Job, DeletionMark, Event |

## Context

Once files are stored, an application looks them up, renames them, moves them between folders, describes them with metadata, and deletes what it no longer needs. Large clean-ups and changes of thousands of files must not block a call, so they become tasks that run in the background.

## Preconditions

- The application holds `files:read` to read, `files:write` to change and `files:delete` to delete, and may see the libraries involved.

## Postconditions

- Success: the files read are answered with only the libraries the identity may see; each real change is saved with `file_updated` carrying only what changed; each deleted file is gone at the provider and here, with a deletion mark and `file_deleted`.
- Failure: a refused item changes nothing; in a batch, each item reports its own result.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Lists the files of a library, newest first, filtered by folder, status, media type (exact or `type/*`), language, text of the name and last change, up to 200 per page (`GET /v1/libraries/{provider}/{external_id}/files`). | Answers the page in HAL, by number or by cursor, with its links; with `include`, adds the renditions the provider tells and the attachments. |
| 2 | Reads one file (`GET /v1/files/{uuid}`) or up to 500 (`POST /v1/files/batch/get`). | Answers the files found and lists the `uuid`s not found. |
| 3 | Changes the name, folder or metadata of a file (`PATCH /v1/files/{uuid}`). | Saves only what differs, creates the folder when it is new, and writes `file_updated` with those fields only. |
| 4 | Deletes a file (`DELETE /v1/files/{uuid}`). | Deletes the content at the provider, then the record with its attachments, uploads and grants; leaves a deletion mark and writes `file_deleted`. |
| 5 | Organises folders (`GET`, `POST`, `DELETE /v1/libraries/{provider}/{external_id}/folders`). | Lists the folders with their number of files, creates them, and deletes a folder with its subfolders when they hold no file. |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 3, 4 | Changes or deletions of up to 10,000 files in one call (`POST /v1/files/batch/update`, `POST /v1/files/batch/delete`). | Up to 100 are done in the call and answered `200` with the result of each item (`updated`, `deleted`, `not_found`, or `rejected` with its code); more are answered `202` with a task. | End |
| A2 | A1 | The batch became a task. | The worker runs it in chunks of the batch with the libraries of whoever asked, moves its counters and closes it; `GET /v1/tasks/{uuid}` shows how far it went. | End |
| A3 | 3 | Nothing really changes. | Saves nothing and writes no event. | End |
| A4 | 2 | The application asks the provider again (`POST /v1/files/{uuid}/refresh`). | Reads the state with one call and applies it; when the provider no longer has an available file, forgets it and answers `404`. | End |
| A5 | 5 | The folder or one of its subfolders still holds files. | Answers `409 folder_not_empty`. | Step 5 |
| A6 | 1 | `include` names something other than `renditions` and `attachments`. | Answers `400 invalid_request`. | Step 1 |
| A7 | any | The file or the library is one the identity may not see. | Answers `404`, or `not_found` for that item of a batch. | End |

## Business rules

| ID | Rule |
| --- | --- |
| RN-001 | Every identifier the service shows is a `uuid`. |
| RN-002 | A library an identity may not see answers as if it did not exist. |
| RN-006 | `file_updated` carries only what really changed. |
| RN-007 | Batches of up to 100 run in the call; up to 10,000 become a task. |
| RN-012 | A deleted file leaves a mark that keeps it from coming back. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
