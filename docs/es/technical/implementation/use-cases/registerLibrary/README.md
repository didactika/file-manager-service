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
| `LibrariesController` | controlador | `src/modules/libraries/libraries.controller.ts:11` | sí |
| `LibrariesService.register` | servicio | `src/modules/libraries/libraries.service.ts:83` | sí |
| `LibrariesService.update` | servicio | `src/modules/libraries/libraries.service.ts:119` | sí |
| `LibrariesService.remove` | servicio | `src/modules/libraries/libraries.service.ts:144` | sí |
| `LibrariesService.setCredentials` | servicio | `src/modules/libraries/libraries.service.ts:164` | sí |
| `SecretStore` | servicio | `src/modules/secrets/secret-store.service.ts:23` | sí |
| `LibraryResolver` | servicio | `src/modules/libraries/library.resolver.ts:17` | sí |
| `ProviderRegistry.get` | servicio | `src/modules/providers/core/provider-registry.ts:46` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "registers a library once and publishes the fact" | flujo principal, A2 | `tests/integration/api-flow.spec.ts:61` |
| "hides libraries the key may not see, as if they did not exist" | A8, RN-002 | `tests/integration/api-flow.spec.ts:70` |
| "rejects a body with fields the contract does not have" | A3 | `tests/integration/api-flow.spec.ts:78` |
| "refuses a library whose password is wrong" | A5 | `tests/providers/bunny.spec.ts:33` |
| "opens its library and refuses a wrong key" | A5 | `tests/providers/bunny.spec.ts:49` |
| "encrypts so that the value is not readable and decrypts it back" | paso 6, RN-003 | `tests/unit/shared.spec.ts:32` |
| "reads references from the secret directory and nothing outside it" | paso 5 | `tests/unit/shared.spec.ts:50` |
