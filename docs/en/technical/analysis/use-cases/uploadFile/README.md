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
| FilesApi | boundary | Receives the creation of a file. |
| UploadsApi | boundary | Receives the content that goes through the service. |
| AccessGuard | control | Checks the key or token, the scope of the route and the libraries the identity may see. |
| FileController | control | Creates the file and hands out its upload. |
| JobController | control | Claims the jobs of the queue, runs and retries them. |
| FileStateController | control | Applies what the provider says to a file and publishes only what changed. |
| ProviderGateway | control | Speaks to the provider through its module. |
| File, Upload, Job, Event | entity | The record, the upload in progress, the check and the facts. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

The service never stores the content. The provider is called before the transaction, so a file is written only when the provider could reserve it; the first check is queued in the same transaction, so no file is left without a way of becoming available when the provider sends no notice.
