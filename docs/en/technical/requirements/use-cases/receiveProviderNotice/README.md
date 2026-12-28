---
id: UC-008
name: receiveProviderNotice
title: Receive a provider notice
actor: StorageProvider
package: Files
status: draft
origin: code
sourceOfTruth: code
requirement: RF-011
entryPoints: "POST /v1/providers/:provider/webhooks/:external_id, PROVIDER_NOTIFICATION"
includes: 
extends: 
---

# UC-008 Receive a provider notice

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/receiveProviderNotice/README.md) | [Design](../../../design/use-cases/receiveProviderNotice/README.md) | [Implementation](../../../implementation/use-cases/receiveProviderNotice/README.md) | [Tests](../../../implementation/use-cases/receiveProviderNotice/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Storage provider |
| Package | Files |
| Goal | Tell the service that something happened to a file, so that its record follows the provider. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-011 |
| Domain entities | File, Library, Job, Event, AuditEntry |

## Context

Some providers, such as a video library that encodes what it receives, send a notice when a file changes: the encoding ended, the video was deleted. The service treats the notice only as a hint: it checks the signature, and a job reads the real state from the provider before anything changes. A forged or repeated notice costs at most one call to the provider.

## Preconditions

- The library is registered, its module offers `webhooks` and the library has the secret that signs its notices.

## Postconditions

- Success: a `PROVIDER_NOTIFICATION` job is queued and, once run, the file follows the state of the provider with the matching fact.
- Failure: nothing is queued; a notice whose signature does not match is written in the audit log.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Posts a notice to `POST /v1/providers/{provider}/webhooks/{external_id}`, with no key of the service. | Opens the library the address names with its provider and its `external_id`, and requires the capability `webhooks`. |
| 2 |  | Has the module check the signature of the raw body with the secret of the library and read which file the notice names. |
| 3 |  | Queues one `PROVIDER_NOTIFICATION` job for that library and file, and answers `202`. |
| 4 |  | The worker finds the file by its place at the provider, reads its state there and applies it: `file_available` when the content became ready, `file_updated` when its size or duration changed, `file_deleted` when an available file is gone. |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 2 | The signature does not match, or the notice names another library. | Answers `401 invalid_signature` and writes the refusal in the audit log; nothing is queued. | End |
| A2 | 1 | The library is unknown, or its module does not take notices. | Answers `404`, or `501 not_supported`. | End |
| A3 | 3 | A job for the same file is still waiting. | Does not queue a second one. | End |
| A4 | 4 | The file is not known here: created outside the service, or deleted through it. | Skips the job; a synchronisation adopts files created outside. | End |
| A5 | 4 | The library was removed meanwhile. | Skips the job. | End |

## Business rules

| ID | Rule |
| --- | --- |
| RN-004 | A `pending_upload` file the provider does not have is not deleted. |
| RN-015 | A notice is a hint: the state is read from the provider before anything changes. |
| RN-019 | The same job is not queued twice while one is unfinished. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
