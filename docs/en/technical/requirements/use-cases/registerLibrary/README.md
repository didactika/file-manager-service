---
id: UC-001
name: registerLibrary
title: Register and maintain a library
actor: Operator
package: Libraries
status: draft
origin: code
sourceOfTruth: code
requirement: RF-001, RF-002
entryPoints: "GET /v1/providers, GET /v1/providers/:provider, GET /v1/libraries, GET /v1/libraries/:provider, POST /v1/libraries/:provider, GET /v1/libraries/:provider/:external_id, PATCH /v1/libraries/:provider/:external_id, DELETE /v1/libraries/:provider/:external_id, PUT /v1/libraries/:provider/:external_id/credentials, GET /v1/providers/bunny-stream/video-libraries, POST /v1/providers/bunny-stream/video-libraries, POST /v1/providers/bunny-stream/video-libraries/:id/registration, PUT /v1/providers/bunny-stream/video-libraries/:id/webhook, POST /v1/providers/bunny-storage/storage-zones"
includes: 
extends: 
---

# UC-001 Register and maintain a library

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/registerLibrary/README.md) | [Design](../../../design/use-cases/registerLibrary/README.md) | [Implementation](../../../implementation/use-cases/registerLibrary/README.md) | [Tests](../../../implementation/use-cases/registerLibrary/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Operator |
| Package | Libraries |
| Goal | Make a storage place of a provider available to applications, with its settings and credentials, and keep it in line. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-001, RF-002 |
| Domain entities | Library, LibraryCredential, ProviderModule, Event |

## Context

A library is a place where a provider keeps files: a bucket, a container, a video library, a folder of a disk or a WebDAV share. Applications only name it; the operator registers it once with its provider and the identifier the provider gives it, and hands the service the credentials that open it, so that no application ever holds them.

## Preconditions

- The operator calls with a service key or a token that holds the scope `libraries:admin` and may see the library, or every library of its provider.
- The provider module is turned on in `PROVIDERS`.

## Postconditions

- Success: the library exists once per provider and place at the provider, and is named by the two: its provider and its `external_id`; its credentials are kept, encrypted or as references, only after the provider accepted them; `library_registered`, `library_updated` or `library_removed` is in the outbox with the change, and the action is in the audit log.
- Failure: nothing is saved; credentials the provider refused are never stored.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Lists the provider modules of the deployment (`GET /v1/providers`). | Answers each module with its capabilities, the name and the schema of its block and the names of the credentials it asks for. |
| 2 | Registers the library at its provider, with its name and the block of the provider, which says where the library is at the provider and its settings (`POST /v1/libraries/{provider}`). | Checks the settings against the module and refuses a library that is already registered. What identifies the library at the provider becomes its `external_id`. |
| 3 |  | When the module needs no credentials, opens the library at the provider at once. |
| 4 |  | Saves the library and writes `library_registered` in one transaction, and answers `201`. |
| 5 | Sets the credentials, as values or as `secret:<name>` references to the secret directory (`PUT /v1/libraries/{provider}/{external_id}/credentials`). | Checks that every name is known and every required one is set, resolves the references and opens the library at the provider with them. |
| 6 |  | Keeps the values encrypted with the master key and the references as names, and answers only their names, sources, dates and the last four characters of values of at least 12 characters. |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 2 | The provider module is unknown or not turned on. | Answers `422 provider_not_available`. | End |
| A2 | 2 | The library is already registered. | Answers `409 library_exists`. | End |
| A3 | 2 | A setting is not valid for the module, or the body holds a field it does not have, such as the block of another provider. | Answers `400 invalid_request` naming it. | Step 2 |
| A4 | 5 | A credential name is unknown, or a required one has never been set and is missing. | Answers `400 invalid_request` with the names. | Step 5 |
| A5 | 3, 5 | The provider refuses the library or the credentials. | Answers the error of the module (`422 library_not_found_at_provider` or `502 provider_error`); nothing is stored. | Step 5 |
| A6 | 2 | The operator changes the name or the settings in the block of the provider (`PATCH /v1/libraries/{provider}/{external_id}`). | Saves them; writes `library_updated` when the name changed. A block that names another place at the provider answers `422 library_place_fixed`. | End |
| A7 | 2 | The operator removes the library (`DELETE /v1/libraries/{provider}/{external_id}`). | Deletes it with its credentials, files, folders and what hangs from them, writes `library_removed` and answers `204`; the content stays at the provider. | End |
| A8 | any | The identity may not see the library. | Answers `404`, as if it did not exist. | End |
| A9 | 1 | The operator or an application lists the libraries, or reads one (`GET /v1/libraries`, `GET /v1/libraries/{provider}`, `GET /v1/libraries/{provider}/{external_id}`), with the scope `files:read`. | Answers only the libraries the identity may see. | End |
| A10 | 2 | The deployment holds the key of a Bunny account. | Lists and creates video libraries, registers one with its webhook, and creates storage zones (`/v1/providers/bunny-stream/video-libraries`, `/v1/providers/bunny-storage/storage-zones`). | End |

## Business rules

| ID | Rule |
| --- | --- |
| RN-002 | A library an identity may not see answers as if it did not exist. |
| RN-003 | Credentials are checked at the provider before they are kept, and never returned. |
| RN-005 | Every change writes its event in the same transaction. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
