---
id: UC-018
name: deleteFolder
title: Delete a folder
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-006
entryPoints: "DELETE /v1/libraries/:provider/:external_id/folders"
includes: 
extends: 
---

# UC-018 Delete a folder

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/deleteFolder/README.md) | [Design](../../../design/use-cases/deleteFolder/README.md) | [Implementation](../../../implementation/use-cases/deleteFolder/README.md) | [Tests](../../../implementation/use-cases/deleteFolder/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Application |
| Package | Files |
| Goal | Remove a folder, and its subfolders, that hold no file. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-006 |
| Domain entities | Folder, File, Library |

## Context

An application tidies up a grouping it no longer uses. Files are never deleted along with a folder.

## Preconditions

- The application holds `files:delete` and may see the library.

## Postconditions

- Success: the folder and its subfolders are gone and the action is in the audit log.
- Failure: nothing is deleted.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Deletes a folder by its path (`DELETE /v1/libraries/{provider}/{external_id}/folders`). | Checks that neither it nor its subfolders hold files, deletes them and answers `204`. |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 1 | The folder or one of its subfolders still holds files. | Answers `409 folder_not_empty`. | End |
| A2 | 1 | There is no such folder, or the identity may not see the library. | Answers `404`. | End |

## Business rules

| ID | Rule |
| --- | --- |
| RN-002 | A library an identity may not see answers as if it did not exist. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
