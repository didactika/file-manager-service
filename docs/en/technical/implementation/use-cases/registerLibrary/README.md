---
id: UC-001
name: registerLibrary
title: Register and maintain a library
status: draft
origin: code
sourceOfTruth: code
---

# UC-001 Register and maintain a library — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/registerLibrary/README.md) | [Analysis](../../../analysis/use-cases/registerLibrary/README.md) | [Design](../../../design/use-cases/registerLibrary/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/registerLibrary/README.md#tests) |

Design: [README](../../../design/use-cases/registerLibrary/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `LibrariesController` | controller | `src/modules/libraries/libraries.controller.ts:14` | yes |
| `LibrariesService.register` | service | `src/modules/libraries/libraries.service.ts:71` | yes |
| `LibrariesService.update` | service | `src/modules/libraries/libraries.service.ts:136` | yes |
| `LibrariesService.remove` | service | `src/modules/libraries/libraries.service.ts:171` | yes |
| `LibrariesService.setCredentials` | service | `src/modules/libraries/libraries.service.ts:191` | yes |
| `SecretStore` | service | `src/modules/secrets/secret-store.service.ts:23` | yes |
| `LibraryResolver` | service | `src/modules/libraries/library.resolver.ts:17` | yes |
| `ProviderRegistry.get` | service | `src/modules/providers/core/provider-registry.ts:56` | yes |
| `LibrariesService.create` | service | `src/modules/libraries/libraries.service.ts:94` | yes |
| `LibraryKey` | utility | `src/modules/libraries/library-key.ts:5` | yes |
| `ProvidersController` | controller | `src/modules/providers/providers.controller.ts:15` | yes |
| `ProviderCatalogue` | service | `src/modules/providers/core/provider-catalogue.ts:14` | yes |
| `ProviderBlock` | utility | `src/modules/providers/core/provider-block.ts:14` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "registers a library once and publishes the fact" | main flow, A2 | `tests/integration/api-flow.spec.ts:62` |
| "knows a library by the key it was registered with, which no other library may take" | main flow, A9, RN-002 | `tests/integration/api-flow.spec.ts:78` |
| "gives a library without a key the one its name gives, numbered when it is taken" | step 2 | `tests/integration/api-flow.spec.ts:96` |
| "takes what is of the provider only in the block of that provider" | A3 | `tests/integration/api-flow.spec.ts:105` |
| "describes its providers so that a client can register a library of any of them" | step 1 | `tests/integration/api-flow.spec.ts:118` |
| "hides libraries the key may not see, as if they did not exist" | A8, RN-002 | `tests/integration/api-flow.spec.ts:141` |
| "rejects a body with fields the contract does not have" | A3 | `tests/integration/api-flow.spec.ts:149` |
| "refuses a library whose password is wrong" | A5 | `tests/providers/bunny.spec.ts:33` |
| "opens its library and refuses a wrong key" | A5 | `tests/providers/bunny.spec.ts:49` |
| "encrypts so that the value is not readable and decrypts it back" | step 6, RN-003 | `tests/unit/shared.spec.ts:32` |
| "reads references from the secret directory and nothing outside it" | step 5 | `tests/unit/shared.spec.ts:50` |
