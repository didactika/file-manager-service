---
id: UC-012
name: openFile
title: Read a file
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-005
entryPoints: "GET /v1/files/:uuid, POST /v1/files/batch/get"
includes: 
extends: 
---

# UC-012 Read a file

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/openFile/README.md) | [Design](../../../design/use-cases/openFile/README.md) | [Implementation](../../../implementation/use-cases/openFile/README.md) | [Tests](../../../implementation/use-cases/openFile/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Application |
| Package | Files |
| Goal | Read the record of one file, or of several at once, by their `uuid`. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-005 |
| Domain entities | File, Library, Attachment, Rendition, DeletionMark |

## Context

An application that keeps the `uuid` of its files asks for their state: what they are, where they are filed, which versions can be read and which attachments they carry.

## Preconditions

- The application holds `files:read` and may see the libraries involved.

## Postconditions

- Success: the files the identity may see are answered; nothing changes.
- Failure: nothing is answered about a file the identity may not see.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Reads one file (`GET /v1/files/{uuid}`), optionally with `include`. | Answers the file with the block of its provider and what `include` asks for. |
| 2 | Reads up to 500 files at once (`POST /v1/files/batch/get`). | Answers the files found in `items` and the `uuid`s of the others in `not_found`. |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 1 | The file does not exist, or is in a library the identity may not see. | Answers `404`. | End |
| A2 | 1 | The file was deleted and its deletion mark still counts. | Answers `410 file_deleted`. | End |
| A3 | 1, 2 | Renditions are asked for a file that is not `available`. | Answers an empty list of renditions. | End |

## Business rules

| ID | Rule |
| --- | --- |
| RN-001 | Every identifier the service shows is a `uuid`. |
| RN-002 | A library an identity may not see answers as if it did not exist. |
| RN-012 | A deleted file leaves a mark that keeps it from coming back. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
