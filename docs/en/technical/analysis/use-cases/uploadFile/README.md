---
id: UC-002
name: uploadFile
title: Upload a file
status: draft
origin: code
sourceOfTruth: code
---

# UC-002 Upload a file — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/uploadFile/README.md) | **Analysis** | [Design](../../../design/use-cases/uploadFile/README.md) | [Implementation](../../../implementation/use-cases/uploadFile/README.md) | [Tests](../../../implementation/use-cases/uploadFile/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/uploadFile/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| HTTP API | boundary | Receives the request for a file. |
| Public addresses | boundary | Receives the content of an upload through the service. |
| File manager | control | Validates the request, reserves the file and writes it with its upload and first check. |
| Provider gateway | control | Reserves the file, signs the grant or writes the content, reads the state. |
| File state keeper | control | Applies the state of the provider and writes `file_available` once. |
| Worker | control | Runs the check job, every few seconds while the file is new. |
| File, Upload, Job, Event | entity | The record, the pending upload, the check and the facts. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

The service never stores the content. The provider is called before the transaction, so a file is written only when the provider could reserve it; the first check is queued in the same transaction, so no file is left without a way of becoming available when the provider sends no notice.
