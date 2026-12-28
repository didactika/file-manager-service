---
id: UC-004
name: shareFile
title: Share a file with a read grant
actor: Application
package: Sharing
status: draft
origin: code
sourceOfTruth: code
requirement: RF-007
entryPoints: "POST /v1/files/:uuid/grants, GET /v1/grants/:uuid, DELETE /v1/grants/:uuid"
includes: 
extends: 
---

# UC-004 Share a file with a read grant

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/shareFile/README.md) | [Design](../../../design/use-cases/shareFile/README.md) | [Implementation](../../../implementation/use-cases/shareFile/README.md) | [Tests](../../../implementation/use-cases/shareFile/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Application |
| Package | Sharing |
| Goal | Let another system read one rendition of a file for a while, without giving it any credential. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-007 |
| Domain entities | ReadGrant, File, Rendition |

## Context

Another system, such as a player or a processing service, needs to read a file. The application does not hand it a key of the service nor an address of the provider; it asks for a read grant: an address of the service that expires, can be limited to a number of uses and can be revoked.

## Preconditions

- The application holds `grants:create` and may see the library of the file.
- The file is `available`.

## Postconditions

- Success: a grant exists with the SHA-256 of its token, its rendition, expiry, uses allowed and creator; its address has been answered once and is never shown again; the action is in the audit log.
- Failure: no grant is written.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Asks for a read grant of a file, with a rendition (`original` by default), a duration and a number of uses (`POST /v1/files/{uuid}/grants`). | Checks that the file is visible and `available`. |
| 2 |  | For a rendition other than `original`, asks the provider for the renditions of the file and checks that it exists. |
| 3 |  | Creates a token of 256 random bits and keeps only its SHA-256, with an expiry of at most `READ_GRANT_MAX_SECONDS`, the uses allowed and who created it. |
| 4 |  | Answers `201` with the `uuid` of the grant and its address `<PUBLIC_BASE_URL>/v1/content/<token>`. |
| 5 | Gives the address to the other system. |  |
| 5b | Reads the state of a grant when it needs it (`GET /v1/grants/{uuid}`). | Answers its status, rendition, expiry and uses, never its address. |
| 6 | Revokes the grant when it is no longer needed (`DELETE /v1/grants/{uuid}`). | Marks it revoked; it stops working at once and answers `204`. |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 1 | The content of the file has not arrived. | Answers `409 file_not_available`. | End |
| A2 | 2 | The file has no such rendition. | Answers `404`. | End |
| A3 | 1 | The duration asked is longer than the maximum. | Shortens it to `READ_GRANT_MAX_SECONDS`. | Step 3 |
| A4 | 6 | No grant has that `uuid`, or its file is in a library the identity may not see. | Answers `404`. | End |

## Business rules

| ID | Rule |
| --- | --- |
| RN-008 | A grant works only while it is not revoked, not expired and has uses left; only the SHA-256 of its token is kept. |
| RN-009 | A grant lasts at most `READ_GRANT_MAX_SECONDS`. |
| RN-010 | A grant is issued only for an available file and a rendition the provider has. |
| RN-023 | For `audio`, the lightest rendition with audio that the provider serves now is read; one that fails is passed over. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
