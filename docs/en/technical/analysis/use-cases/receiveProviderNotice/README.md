---
id: UC-008
name: receiveProviderNotice
title: Receive a provider notice
status: draft
origin: code
sourceOfTruth: code
---

# UC-008 Receive a provider notice — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/receiveProviderNotice/README.md) | **Analysis** | [Design](../../../design/use-cases/receiveProviderNotice/README.md) | [Implementation](../../../implementation/use-cases/receiveProviderNotice/README.md) | [Tests](../../../implementation/use-cases/receiveProviderNotice/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/receiveProviderNotice/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| WebhooksApi | boundary | Receives the signed notices of providers. |
| ProviderGateway | control | Speaks to the provider through its module. |
| JobController | control | Claims the jobs of the queue, runs and retries them. |
| FileStateController | control | Applies what the provider says to a file and publishes only what changed. |
| Job, File, Event | entity | The pending notice, the record and its facts. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

The API never applies a notice itself: it only queues the job, so a burst of notices costs one row each and the work is done at the pace of the worker. Of the modules of the service, Bunny Stream takes notices, signed with HMAC-SHA256 and compared in constant time.
