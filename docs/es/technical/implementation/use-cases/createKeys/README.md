---
id: UC-021
name: createKeys
title: Crear claves
status: draft
origin: code
sourceOfTruth: code
---

# UC-021 Crear claves — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/createKeys/README.md) | [Análisis](../../../analysis/use-cases/createKeys/README.md) | [Diseño](../../../design/use-cases/createKeys/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/createKeys/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/createKeys/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `main` | orden de consola | `src/main.keys.ts:34` | sí |
| `ServiceKeyFormat` | utilidad | `src/modules/auth/service-key.format.ts:8` | sí |
| `EventCrypto` | utilidad | `src/modules/events/security/event-crypto.ts:35` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "prints a key that the printed entry identifies with its id and scopes, and no changed secret" | pasos 1, 2 | `tests/unit/keys-command.spec.ts:83` |
| "keeps the key to the libraries of --libraries" | paso 1 | `tests/unit/keys-command.spec.ts:97` |
| "prints keys and entries with which a signed and sealed message passes" | A1 | `tests/unit/keys-command.spec.ts:167` |
| "lets the signing key sign the types of --types" | A1 | `tests/unit/keys-command.spec.ts:186` |
