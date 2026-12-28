---
id: UC-001
name: registerLibrary
title: Register and maintain a library
status: draft
origin: code
sourceOfTruth: code
---

# UC-001 Register and maintain a library — analysis realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/registerLibrary/README.md) | **Analysis** | [Design](../../../design/use-cases/registerLibrary/README.md) | [Implementation](../../../implementation/use-cases/registerLibrary/README.md) | [Tests](../../../implementation/use-cases/registerLibrary/README.md#tests) |

Requirements: [README](../../../requirements/use-cases/registerLibrary/README.md)

## Participating classes

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| LibrariesApi | boundary | Receives the library routes. |
| AccessGuard | control | Checks the key or token, the scope of the route and the libraries the identity may see. |
| LibraryController | control | Registers libraries and checks their settings and credentials. |
| ProviderGateway | control | Speaks to the provider through its module. |
| EventOutbox | control | Writes each event in the transaction of its change. |
| Library, LibraryCredential, ProviderModule, Event | entity | What is registered, how it is opened and what is told. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

The provider is asked before anything is stored, so a library that cannot be opened is never registered with credentials. The values are decrypted only when a call needs them, for that call, by the library resolver.
