---
id: UC-003
name: openFiles
title: Find files
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-005
entryPoints: "GET /v1/libraries/:provider/:external_id/files"
includes: 
extends: 
---

# UC-003 Find files

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/openFiles/README.md) | [Design](../../../design/use-cases/openFiles/README.md) | [Implementation](../../../implementation/use-cases/openFiles/README.md) | [Tests](../../../implementation/use-cases/openFiles/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Application |
| Package | Files |
| Goal | Find the files of a library by their folder, state, type, name or last change, page by page. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-005 |
| Domain entities | File, Library, Attachment, Rendition |

## Context

Once files are stored, an application looks them up. A library may hold many of them, so the list is read in pages and a long list costs the same at its end as at its start.

## Preconditions

- The application holds `files:read` and may see the library.

## Postconditions

- Success: the application receives one page of files with its links; nothing changes.
- Failure: a wrong filter or page is refused; nothing changes.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Lists the files of a library (`GET /v1/libraries/{provider}/{external_id}/files`), filtered by `uuid`, `folder`, `status`, `media_type` (exact or `type/*`), `q` and `updated_since`, with up to 200 per page. | Opens the library and answers the page in HAL, newest first, continued by cursor, or by number when `page` is given. |
| 2 | Asks for `include=renditions`, `include=attachments` or both. | Adds the attachments from the database and the renditions each file keeps; only those older than `RENDITIONS_CACHE_SECONDS` are asked of the provider again. |
| 3 | Follows the link to the next page. | Continues after the last file of the page before. |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 1 | Both `page` and `cursor` are sent, the cursor was not written by the service, or a parameter is not in the contract. | Answers `400`. | Step 1 |
| A2 | 2 | `include` names something other than `renditions` and `attachments`. | Answers `400`. | Step 1 |
| A3 | 1 | The identity may not see the library. | Answers `404`. | End |

## Business rules

| ID | Rule |
| --- | --- |
| RN-001 | Every identifier the service shows is a `uuid`. |
| RN-002 | A library an identity may not see answers as if it did not exist. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
