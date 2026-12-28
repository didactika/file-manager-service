---
id: UC-017
name: createFolder
title: Create a folder
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-006
entryPoints: "POST /v1/libraries/:provider/:external_id/folders"
includes: 
extends: 
---

# UC-017 Create a folder

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/createFolder/README.md) | [Design](../../../design/use-cases/createFolder/README.md) | [Implementation](../../../implementation/use-cases/createFolder/README.md) | [Tests](../../../implementation/use-cases/createFolder/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Application |
| Package | Files |
| Goal | Create an empty folder in a library. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-006 |
| Domain entities | Folder, Library |

## Context

An application prepares the grouping before it has files to put in it.

## Preconditions

- The application holds `files:write` and may see the library.

## Postconditions

- Success: the folder exists and the action is in the audit log.
- Failure: nothing is created.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Creates a folder with its path (`POST /v1/libraries/{provider}/{external_id}/folders`). | Saves it and answers `201` with its path and number of files. |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 1 | The folder already exists. | Answers it the same way; it is not an error. | End |
| A2 | 1 | The path is not valid. | Answers `400`. | Step 1 |
| A3 | 1 | The identity may not see the library. | Answers `404`. | End |

## Business rules

| ID | Rule |
| --- | --- |
| RN-002 | A library an identity may not see answers as if it did not exist. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
