---
id: UC-016
name: openFolders
title: List the folders
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-006
entryPoints: "GET /v1/libraries/:provider/:external_id/folders"
includes: 
extends: 
---

# UC-016 List the folders

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/openFolders/README.md) | [Design](../../../design/use-cases/openFolders/README.md) | [Implementation](../../../implementation/use-cases/openFolders/README.md) | [Tests](../../../implementation/use-cases/openFolders/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Application |
| Package | Files |
| Goal | See how the files of a library are grouped. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-006 |
| Domain entities | Folder, File, Library |

## Context

Folders group the files of a library. An application reads them to show a tree or to choose where to file something.

## Preconditions

- The application holds `files:read` and may see the library.

## Postconditions

- Success: the application receives one page of folders; nothing changes.
- Failure: nothing is answered about a library the identity may not see.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Lists the folders of a library (`GET /v1/libraries/{provider}/{external_id}/folders`). | Answers a HAL page of folders by path, each with the number of files it holds directly. |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 1 | `parent` is given. | Answers only the folders directly inside it. | End |
| A2 | 1 | The identity may not see the library. | Answers `404`. | End |

## Business rules

| ID | Rule |
| --- | --- |
| RN-002 | A library an identity may not see answers as if it did not exist. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
