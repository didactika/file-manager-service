---
id: UC-014
name: refreshFile
title: Refresh a file from its provider
status: draft
origin: code
sourceOfTruth: code
---

# UC-014 Refresh a file from its provider — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/refreshFile/README.md) | **Analysis** | [Design](../../../design/use-cases/refreshFile/README.md) | [Implementation](../../../implementation/use-cases/refreshFile/README.md) | [Tests](../../../implementation/use-cases/refreshFile/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/refreshFile/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| FilesApi | boundary | Receives the refresh route. |
| AccessGuard | control | Checks the scope of the route and the libraries the identity may see. |
| FileController | control | Finds the file and asks for its state. |
| ProviderGateway | control | Reads the state at the provider. |
| FileStateController | control | Applies the state and publishes only what changed. |
| File, Event | entity | The record and its facts. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

The same rules apply a state whether it comes from a refresh, a notice, a check or a synchronisation.
