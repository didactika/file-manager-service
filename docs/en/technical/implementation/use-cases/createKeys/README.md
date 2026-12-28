---
id: UC-021
name: createKeys
title: Create keys
status: draft
origin: code
sourceOfTruth: code
---

# UC-021 Create keys — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/createKeys/README.md) | [Analysis](../../../analysis/use-cases/createKeys/README.md) | [Design](../../../design/use-cases/createKeys/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/createKeys/README.md#tests) |

Design: [README](../../../design/use-cases/createKeys/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `main` | command | `src/main.keys.ts:34` | yes |
| `ServiceKeyFormat` | utility | `src/modules/auth/service-key.format.ts:8` | yes |
| `EventCrypto` | utility | `src/modules/events/security/event-crypto.ts:35` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "prints a key that the printed entry identifies with its id and scopes, and no changed secret" | steps 1, 2 | `tests/unit/keys-command.spec.ts:83` |
| "keeps the key to the libraries of --libraries" | step 1 | `tests/unit/keys-command.spec.ts:97` |
| "prints keys and entries with which a signed and sealed message passes" | A1 | `tests/unit/keys-command.spec.ts:167` |
| "lets the signing key sign the types of --types" | A1 | `tests/unit/keys-command.spec.ts:186` |
