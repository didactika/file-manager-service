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
| HTTP API | boundary | Receives the request and the follow-up of the task. |
| Library manager | control | Creates the task or answers the running one. |
| Synchroniser | control | Reads the provider page by page, adopts, brings in line and removes. |
| File state keeper | control | Applies the state of each known file and forgets the missing ones. |
| Provider gateway | control | Lists the library. |
| Worker | control | Runs one page per job; each page queues the next. |
| Library, File, Task, Event | entity | The library, its files, the progress and the facts. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

Each page queues the next one because a provider gives the start of a page only with the previous one. Adopting a page needs no extra call to the provider: the listing tells name, size, state, renditions and attachments. An adopted attachment whose key ends in `-auto` is recorded as `generated`, the others as `manual`.
