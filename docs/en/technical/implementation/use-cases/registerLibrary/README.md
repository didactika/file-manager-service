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
| `LibrariesController` | controller | `src/modules/libraries/libraries.controller.ts:11` | yes |
| `LibrariesService.register` | service | `src/modules/libraries/libraries.service.ts:83` | yes |
| `LibrariesService.update` | service | `src/modules/libraries/libraries.service.ts:119` | yes |
| `LibrariesService.remove` | service | `src/modules/libraries/libraries.service.ts:144` | yes |
| `LibrariesService.setCredentials` | service | `src/modules/libraries/libraries.service.ts:164` | yes |
| `SecretStore` | service | `src/modules/secrets/secret-store.service.ts:23` | yes |
| `LibraryResolver` | service | `src/modules/libraries/library.resolver.ts:17` | yes |
| `ProviderRegistry.get` | service | `src/modules/providers/core/provider-registry.ts:46` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "registers a library once and publishes the fact" | main flow, A2 | `tests/integration/api-flow.spec.ts:61` |
| "hides libraries the key may not see, as if they did not exist" | A8, RN-002 | `tests/integration/api-flow.spec.ts:70` |
| "rejects a body with fields the contract does not have" | A3 | `tests/integration/api-flow.spec.ts:78` |
| "refuses a library whose password is wrong" | A5 | `tests/providers/bunny.spec.ts:33` |
| "opens its library and refuses a wrong key" | A5 | `tests/providers/bunny.spec.ts:49` |
| "encrypts so that the value is not readable and decrypts it back" | step 6, RN-003 | `tests/unit/shared.spec.ts:32` |
| "reads references from the secret directory and nothing outside it" | step 5 | `tests/unit/shared.spec.ts:50` |
