---
id: UC-014
name: refreshFile
title: Refresh a file from its provider
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-005
entryPoints: "POST /v1/files/:uuid/refresh"
includes: 
extends: 
---

# UC-014 Refresh a file from its provider

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/refreshFile/README.md) | [Design](../../../design/use-cases/refreshFile/README.md) | [Implementation](../../../implementation/use-cases/refreshFile/README.md) | [Tests](../../../implementation/use-cases/refreshFile/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Application |
| Package | Files |
| Goal | Read the state of a file at its provider now, without waiting for a notice or a check. |
| Type | Secondary |
| Level | User goal |
| Requirement | RF-005 |
| Domain entities | File, Library, Event, DeletionMark |

## Context

The service learns the state of a file from uploads, notices and checks. When an application suspects that the record is behind, it asks the service to read the provider again.

## Preconditions

- The application holds `files:write` and may see the library of the file.

## Postconditions

- Success: the record follows the provider, with the matching fact.
- Failure: the record stays as it was when the provider cannot answer.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Asks to refresh a file (`POST /v1/files/{uuid}/refresh`). | Finds the file and reads its state at the provider with one call. |
| 2 |  | Applies the state, with the event of what changed, and answers `200` with the file. |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 2 | The provider no longer has a file whose content had arrived. | Forgets it, writes `file_deleted` and answers `404`. | End |
| A2 | 1 | The provider has not reserved the file yet. | Answers the file as it is, without calling the provider. | End |
| A3 | 1 | The file does not exist or may not be seen, or was deleted. | Answers `404`, or `410 file_deleted`. | End |

## Business rules

| ID | Rule |
| --- | --- |
| RN-004 | A file becomes `available` only when the provider says its content is ready; a `pending_upload` file the provider does not have is not deleted. |
| RN-006 | `file_updated` carries only what really changed. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
