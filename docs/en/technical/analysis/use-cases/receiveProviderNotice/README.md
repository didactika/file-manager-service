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
| Public addresses | boundary | Receives the notice; it needs no key. |
| Notice intake | control | Opens the library, has the module check the signature and queues the job. |
| Provider gateway | control | Checks the signature and reads the state of the file. |
| Worker | control | Runs the job. |
| File state keeper | control | Applies the state and writes the fact. |
| File, Job, Event | entity | The record, the queued check and the facts. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

The API never applies a notice itself: it only queues the job, so a burst of notices costs one row each and the work is done at the pace of the worker. Of the modules of the service, Bunny Stream takes notices, signed with HMAC-SHA256 and compared in constant time.
