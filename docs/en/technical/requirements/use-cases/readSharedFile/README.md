---
id: UC-005
name: readSharedFile
title: Read a file with a grant
actor: Other system
package: Sharing
status: draft
origin: code
sourceOfTruth: code
requirement: RF-008
includes: 
extends: 
---

# UC-005 Read a file with a grant

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/readSharedFile/README.md) | [Design](../../../design/use-cases/readSharedFile/README.md) | [Implementation](../../../implementation/use-cases/readSharedFile/README.md) | [Tests](../../../implementation/use-cases/readSharedFile/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Other system |
| Package | Sharing |
| Goal | Read the content of a file with the address of a read grant and nothing else. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-008 |
| Domain entities | ReadGrant, File, Rendition, AuditEntry |

## Context

The other system received an address from an application. It holds no key of the service and no credential of the provider: the token in the address is the only proof it may read. The service lets it read for as long as the grant allows, and sends it to the provider instead of serving the bytes whenever the provider can sign an address.

## Preconditions

- The other system has the address `<PUBLIC_BASE_URL>/v1/content/<token>` of a grant.

## Postconditions

- Success: one use of the grant is counted and written in the audit log; the other system is redirected to an address of the provider signed for `READ_URL_SECONDS`, or receives the content.
- Failure: no use is counted; the refusal is written in the audit log and counted in the metrics.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Opens the address of the grant (`GET /v1/content/{token}`), with no other credential. | Checks the form of the token and counts one use with a single conditional statement that requires the grant not revoked, not expired and with uses left. |
| 2 |  | Writes the use in the audit log. |
| 3 |  | When the module can sign, answers `302` to an address of the provider for the rendition of the grant, signed for `READ_URL_SECONDS`. |
| 4 | Reads the content from the provider. |  |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 3 | The module cannot sign an address. | Reads the rendition from the provider and streams it with `200`, its media type and its size. | End |
| A2 | 1 | No grant has this token. | Answers `404`. | End |
| A3 | 1 | The grant was revoked, has expired or has no uses left. | Answers `410` with `grant_revoked`, `grant_expired` or `grant_exhausted`, and writes the refusal in the audit log. | End |

## Business rules

| ID | Rule |
| --- | --- |
| RN-008 | A grant works only while it is not revoked, not expired and has uses left; its use is counted in one conditional statement. |
| RN-009 | The address of the provider it leads to lasts `READ_URL_SECONDS`. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
