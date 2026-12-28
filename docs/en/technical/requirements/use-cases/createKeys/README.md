---
id: UC-021
name: createKeys
title: Create keys
actor: Operator
package: Operations
status: draft
origin: code
sourceOfTruth: code
requirement: RF-018
entryPoints: main.keys
includes: 
extends: 
---

# UC-021 Create keys

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../use-case-overview.svg) | **Requirements** | [Analysis](../../../analysis/use-cases/createKeys/README.md) | [Design](../../../design/use-cases/createKeys/README.md) | [Implementation](../../../implementation/use-cases/createKeys/README.md) | [Tests](../../../implementation/use-cases/createKeys/README.md#tests) |

## Use-case information

| Field | Value |
| --- | --- |
| Actor | Operator |
| Package | Operations |
| Goal | Create a service key for a caller, or the keys that sign and seal the messages of the service. |
| Type | Primary, essential |
| Level | User goal |
| Requirement | RF-018 |
| Domain entities | — |

## Context

Callers of the API need a key, and the bus can require signatures and sealed fields. The operator creates both with a command that prints them and writes nothing.

## Preconditions

- The operator can run the image or the built service.

## Postconditions

- Success: the key and the entry to add to the configuration are printed once.
- Failure: an error is printed and the command ends with a non-zero code.

## Main flow

| Step | Actor | System |
| --- | --- | --- |
| 1 | Runs `keys` with `--id`, `--scopes` and, optionally, `--libraries` and `--expires`. | Checks the arguments, creates a random secret and keeps only its Argon2id fingerprint in the entry. |
| 2 |  | Prints the key and the entry for `AUTH_KEYS_FILE`. |
| 3 | Adds the entry to the keys file and hands the key to the caller. |  |

## Alternative flows

| ID | Starts at step | Condition | Behaviour | Ends |
| --- | --- | --- | --- | --- |
| A1 | 1 | `--event-keys` with `--namespace`. | Creates an Ed25519 signing key and an X25519 key, and prints both with the entries other services add to their files; `--types` lists the message types it may sign. | End |
| A2 | 1 | An argument is missing or wrong. | Prints why and ends with code 1. | End |

## Business rules

| ID | Rule |
| --- | --- |
| — | Only the fingerprint of a service key is kept; the key is shown once. |

## Specification

Behaviour source of truth: [specification.puml](./specification.puml)

![Specification](./specification.svg)
