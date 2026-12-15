---
id: UC-001
name: registerLibrary
title: Registrar y mantener una biblioteca
status: draft
origin: code
sourceOfTruth: code
---

# UC-001 Registrar y mantener una biblioteca — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/registerLibrary/README.md) | [Análisis](../../../analysis/use-cases/registerLibrary/README.md) | [Diseño](../../../design/use-cases/registerLibrary/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/registerLibrary/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/registerLibrary/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `LibrariesController` | controlador | `src/modules/libraries/libraries.controller.ts:17` | sí |
| `LibrariesService.register` | servicio | `src/modules/libraries/libraries.service.ts:80` | sí |
| `LibrariesService.update` | servicio | `src/modules/libraries/libraries.service.ts:139` | sí |
| `LibrariesService.remove` | servicio | `src/modules/libraries/libraries.service.ts:174` | sí |
| `LibrariesService.setCredentials` | servicio | `src/modules/libraries/libraries.service.ts:194` | sí |
| `SecretStore` | servicio | `src/modules/secrets/secret-store.service.ts:23` | sí |
| `LibraryResolver` | servicio | `src/modules/libraries/library.resolver.ts:18` | sí |
| `ProviderRegistry.get` | servicio | `src/modules/providers/core/provider-registry.ts:56` | sí |
| `LibrariesService.create` | servicio | `src/modules/libraries/libraries.service.ts:102` | sí |
| `LibraryNames` | utilidad | `src/modules/libraries/library-names.ts:7` | sí |
| `RouteLibrary` | decorador | `src/modules/libraries/library.decorators.ts:7` | sí |
| `ProvidersController` | controlador | `src/modules/providers/providers.controller.ts:15` | sí |
| `ProviderCatalogue` | servicio | `src/modules/providers/core/provider-catalogue.ts:14` | sí |
| `ProviderBlock` | utilidad | `src/modules/providers/core/provider-block.ts:19` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "registers a library once and publishes the fact" | flujo principal, A2 | `tests/integration/api-flow.spec.ts:64` |
| "names a library by its provider and by what identifies it there" | flujo principal, RN-002 | `tests/integration/api-flow.spec.ts:80` |
| "takes an identifier with characters an address has to encode, and gives it back as it is" | paso 2 | `tests/integration/api-flow.spec.ts:98` |
| "lists the libraries of every provider, or of one alone" | paso 2 | `tests/integration/api-flow.spec.ts:115` |
| "takes what is of the provider only in the block of that provider" | A3 | `tests/integration/api-flow.spec.ts:137` |
| "describes its providers so that a client can register a library of any of them" | paso 1 | `tests/integration/api-flow.spec.ts:152` |
| "hides libraries the key may not see, as if they did not exist" | A8, RN-002 | `tests/integration/api-flow.spec.ts:175` |
| "lets a key see one library, or every library of a provider, and nothing else" | A8, RN-002 | `tests/integration/api-flow.spec.ts:185` |
| "rejects a body with fields the contract does not have" | A3 | `tests/integration/api-flow.spec.ts:204` |
| "refuses a library whose password is wrong" | A5 | `tests/providers/bunny.spec.ts:33` |
| "opens its library and refuses a wrong key" | A5 | `tests/providers/bunny.spec.ts:48` |
| "encrypts so that the value is not readable and decrypts it back" | paso 6, RN-003 | `tests/unit/shared.spec.ts:32` |
| "reads references from the secret directory and nothing outside it" | paso 5 | `tests/unit/shared.spec.ts:50` |
