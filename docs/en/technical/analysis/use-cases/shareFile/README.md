---
id: UC-004
name: shareFile
title: Share a file with a read grant
status: draft
origin: code
sourceOfTruth: code
---

# UC-004 Share a file with a read grant — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/shareFile/README.md) | **Analysis** | [Design](../../../design/use-cases/shareFile/README.md) | [Implementation](../../../implementation/use-cases/shareFile/README.md) | [Tests](../../../implementation/use-cases/shareFile/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/shareFile/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| GrantsApi | boundary | Receives the grant routes. |
| AccessGuard | control | Checks the key or token, the scope of the route and the libraries the identity may see. |
| ReadGrantController | control | Issues, reads and revokes read grants. |
| ProviderGateway | control | Speaks to the provider through its module. |
| File, ReadGrant | entity | The file and the grant. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

The token is the only credential of the grant and is not stored: losing the address means asking for a new grant. Creating a grant through the API publishes no event; the same grant asked for through the bus is answered with an event (UC-010).
