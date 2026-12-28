---
id: UC-006
name: keepAttachments
title: Keep attachments of a file
actor: Application
package: Attachments
status: draft
origin: code
sourceOfTruth: code
requirement: RF-009
entryPoints: "GET /v1/files/:uuid/attachments, POST /v1/files/:uuid/attachments/batch, GET /v1/files/:uuid/attachments/:kind/:key, PUT /v1/files/:uuid/attachments/:kind/:key, DELETE /v1/files/:uuid/attachments/:kind/:key"
includes: 
extends: 
---

# UC-006 Keep attachments of a file

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/keepAttachments/README.md) | [Design](../../../design/use-cases/keepAttachments/README.md) | [Implementation](../../../implementation/use-cases/keepAttachments/README.md) | [Tests](../../../implementation/use-cases/keepAttachments/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Application |
| Package | Attachments |
| Goal | Store, read and delete the small files that go with a file, such as captions and thumbnails, without overwriting what it did not mean to. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-009 |
| Domain entities | Attachment, File, Event |

## Context

A video has captions in several languages, a document has a thumbnail. These small files belong to their file and live at the same provider. Several writers may touch the same attachment, so each write can say what it expects to find: nothing (`If-None-Match: *`) or the version it read (`If-Match` with its fingerprint).

## Preconditions

- The application holds `files:read` to read and `attachments:write` to write and delete, and may see the library of the file.
- The provider module offers `attachments`.

## Postconditions

- Success: the content is at the provider and its sheet here with the SHA-256 of the content; `attachment_stored` or `attachment_removed` is written with the change; the action is in the audit log.
- Failure: an attachment whose condition fails is left as it was.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Stores an attachment of a file: kind, key, media type, content in UTF-8 or base64, label, language and origin, with `If-None-Match: *` or `If-Match` (`PUT /v1/files/{uuid}/attachments/{kind}/{key}`). | Checks the file, the capability of the module, the size (at most 5 MiB once decoded) and the condition against the attachment stored now. |
| 2 |  | Writes the content at the provider. |
| 3 |  | In one transaction saves the sheet with the SHA-256 of the content and writes `attachment_stored` when the content, the origin or the language changed. |
| 4 |  | Answers `201` when it was created or `200` when it was replaced, with the sheet and its `ETag`. |
| 5 | Lists the attachments of a file, optionally of one kind, or reads one: its sheet with `Accept: application/json`, its content otherwise (`GET /v1/files/{uuid}/attachments[/{kind}/{key}]`). | Answers the sheets from the database, or the content read from the provider, with the fingerprint as `ETag`. |
| 6 | Deletes an attachment, optionally with `If-Match` (`DELETE /v1/files/{uuid}/attachments/{kind}/{key}`). | Deletes it at the provider, then the sheet, writes `attachment_removed` and answers `204`. |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 1 | The condition does not hold. | Answers `412 precondition_failed`; nothing is written. | End |
| A2 | 1 | Up to 64 attachments of one file at once (`POST /v1/files/{uuid}/attachments/batch`). | Reports each item whose condition fails as `precondition_failed` and stores the others with one write each at the provider and one transaction here; the same `kind/key` twice answers `400`. | End |
| A3 | 1 | The content is over 5 MiB. | Answers `422 attachment_too_large`. | End |
| A4 | 1 | The module keeps no attachments, or not of this kind. | Answers `501 not_supported`, or `422 attachment_kind_not_supported`. | End |
| A5 | 5, 6 | There is no such attachment. | Answers `404`. | End |

## Business rules

| ID | Rule |
| --- | --- |
| RN-011 | A write with `If-None-Match: *` happens only when none exists, one with `If-Match` only when the fingerprint is that one; an attachment is at most 5 MiB. |
| RN-005 | Every change writes its event in the same transaction. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
