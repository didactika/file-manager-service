---
id: UC-007
name: synchroniseLibrary
title: Synchronise a library
status: draft
origin: code
sourceOfTruth: code
---

# UC-007 Synchronise a library — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/synchroniseLibrary/README.md) | **Analysis** | [Design](../../../design/use-cases/synchroniseLibrary/README.md) | [Implementation](../../../implementation/use-cases/synchroniseLibrary/README.md) | [Tests](../../../implementation/use-cases/synchroniseLibrary/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/synchroniseLibrary/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| LibrariesApi | boundary | Receives the request to synchronise. |
| AccessGuard | control | Checks the key or token, the scope of the route and the libraries the identity may see. |
| LibraryController | control | Starts the synchronisation and reads the library page by page. |
| JobController | control | Claims the jobs of the queue, runs and retries them. |
| ProviderGateway | control | Speaks to the provider through its module. |
| FileStateController | control | Applies what the provider says to a file and publishes only what changed. |
| Task, Job, File | entity | The long work, its pages and the records. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

Each page queues the next one because a provider gives the start of a page only with the previous one. Adopting a page needs no extra call to the provider: the listing tells name, size, state, renditions and attachments. An adopted attachment whose key ends in `-auto` is recorded as `generated`, the others as `manual`.
