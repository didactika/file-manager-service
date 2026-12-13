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
| HTTP API | boundary | Receives the routes of libraries and credentials. |
| Access guard | control | Checks the key or token, the scope `libraries:admin` and the libraries the identity may see. |
| Library manager | control | Validates settings and credentials, saves the library and its credentials. |
| Provider gateway | control | Opens the library at the provider to prove that it exists and that the credentials work. |
| Event outbox | control | Writes the event with the change. |
| Library | entity | The registered library and its credentials. |

## Collaboration

![Collaboration](./collaboration.svg)

## Notes

The provider is asked before anything is stored, so a library that cannot be opened is never registered with credentials. The values are decrypted only when a call needs them, for that call, by the library resolver.
