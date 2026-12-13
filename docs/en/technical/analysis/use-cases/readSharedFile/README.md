---
id: UC-005
name: readSharedFile
title: Read a file with a grant
status: draft
origin: code
sourceOfTruth: code
---

# UC-005 Read a file with a grant — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/readSharedFile/README.md) | **Analysis** | [Design](../../../design/use-cases/readSharedFile/README.md) | [Implementation](../../../implementation/use-cases/readSharedFile/README.md) | [Tests](../../../implementation/use-cases/readSharedFile/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/readSharedFile/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| Public addresses | boundary | Receives the address of the grant; it needs no key. |
| Grant manager | control | Counts the use, tells why a grant is refused and picks a redirection or a stream. |
| Provider gateway | control | Signs a reading address or reads the content. |
| Read grant, Audit entry | entity | The grant and its counter; the trace of each use and refusal. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

Two readers racing for the last use cannot both win, because the counter only moves when the condition holds in the same statement. The reason of a refusal is read afterwards from the same row.
