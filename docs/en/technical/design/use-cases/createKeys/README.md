---
id: UC-021
name: createKeys
title: Create keys
status: draft
origin: code
sourceOfTruth: code
---

# UC-021 Create keys — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/createKeys/README.md) | [Analysis](../../../analysis/use-cases/createKeys/README.md) | **Design** | [Implementation](../../../implementation/use-cases/createKeys/README.md) | [Tests](../../../implementation/use-cases/createKeys/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/createKeys/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `main.keys` | command | `src/main.keys.ts` |
| `ServiceKeyFormat` | utility | `src/modules/auth/service-key.format.ts` |
| `EventCrypto` | utility | `src/modules/events/security/event-crypto.ts` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `keys --id --scopes` | `--libraries`, `--expires` | the key and its entry | exit code 1 |
| `keys --event-keys --namespace` | `--types` | two key pairs and their entries | exit code 1 |

## Data touched

| Table or entity | Operation |
| --- | --- |
| — | nothing is read or written |
