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
| ContentApi | boundary | The address of a grant, which needs no key. |
| ReadGrantController | control | Checks the grant, counts its use and records it. |
| ProviderGateway | control | Speaks to the provider through its module. |
| ReadGrant, AuditEntry | entity | The grant and the record of each use or refusal. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

Two readers racing for the last use cannot both win, because the counter only moves when the condition holds in the same statement. The reason of a refusal is read afterwards from the same row.
