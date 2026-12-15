---
id: UC-002
name: uploadFile
title: Upload a file
actor: Application
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-003, RF-004
includes: 
extends: 
---

# UC-002 Upload a file

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/uploadFile/README.md) | [Design](../../../design/use-cases/uploadFile/README.md) | [Implementation](../../../implementation/use-cases/uploadFile/README.md) | [Tests](../../../implementation/use-cases/uploadFile/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Application |
| Package | Files |
| Goal | Store a new file at the provider of a library, with the content going straight to the provider whenever it can. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-003, RF-004 |
| Domain entities | File, Library, Upload, Folder, Job, Event |

## Context

An application has a video, an audio or a document to keep. It asks the service for a file and receives a permission to send the content straight to the provider, so that the content does not pass through the application's servers nor, when the provider can sign, through the service. The file is usable only once the provider holds its content.

## Preconditions

- The application holds the scope `files:write` and may see the library.
- The library is registered and its credentials work.

## Postconditions

- Success: the file exists as `pending` with its upload grant and `file_created` was written; once the provider has the content the file is `available` and `file_available` was written with up to 16 renditions and its attachments.
- Failure: no file is written when the provider could not reserve it; a file whose content never arrives stays `pending`.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Asks for a file in a library with its name and media type and, optionally, its size, folder and metadata (`POST /v1/libraries/{provider}/{external_id}/files`). | Opens the library with its credentials and validates the request. |
| 2 |  | Reserves the file at the provider and signs an upload grant; when the module cannot sign, the grant is `PUT /v1/uploads/{token}` of the service, with a token kept only as SHA-256. |
| 3 |  | In one transaction writes the file as `pending`, its upload, its folder when it is new, the first `UPLOAD_VERIFICATION` job due in `UPLOAD_VERIFICATION_INTERVAL_MS` and `file_created`, and removes a deletion mark left at the same place of the provider. |
| 4 |  | Answers `201` with the file and the grant: protocol, address, headers and expiry. |
| 5 | Sends the content as the grant says. |  |
| 6 |  | Learns that the content arrived, from the end of an upload through it, a provider notice or the check job; reads the state at the provider, makes the file `available` and writes `file_available`. |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 1 | The request carries `source_url`. | Requires `copy_from_url` from the module (`501 not_supported` otherwise) and an HTTPS address of a public host or of `SOURCE_URL_ALLOWED_HOSTS`; asks the provider to copy it and answers no grant. | Step 3 |
| A2 | 1 | The declared size is over `PROXY_UPLOAD_MAX_BYTES` and the module cannot sign. | Answers `422 upload_too_large`. | End |
| A3 | 5 | The grant is an address of the service. | Passes the body to the provider as a stream through a counter that stops it over `PROXY_UPLOAD_MAX_BYTES` (`413 payload_too_large`), deletes the upload and applies the state at once. | Step 6 |
| A4 | 5 | The token is unknown or expired, or the content already arrived. | Answers `404`, or `409 file_already_available`. | End |
| A5 | 6 | The check job finds no content yet. | Waits again without spending an attempt; after `UPLOAD_VERIFICATION_MAX_HOURS` the job stops and the file stays `pending`. | End |
| A6 | 6 | The provider says it could not process the content. | The job spends an attempt and tries again; the last attempt ends it `FAILED` and writes `notification_generated`. | End |

## Business rules

| ID | Rule |
| --- | --- |
| RN-004 | A file becomes `available` only when the provider says its content is ready. |
| RN-005 | Every change writes its event in the same transaction. |
| RN-012 | Creating a file at a place of the provider removes the deletion mark of that place. |
| RN-020 | `source_url` must be HTTPS to a public host or to an allowed one. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
