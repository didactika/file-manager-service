---
id: UC-010
name: orderReadGrant
title: Pedir un permiso de lectura por el bus
status: draft
origin: code
sourceOfTruth: code
---

# UC-010 Pedir un permiso de lectura por el bus — implementación

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/orderReadGrant/README.md) | [Análisis](../../../analysis/use-cases/orderReadGrant/README.md) | [Diseño](../../../design/use-cases/orderReadGrant/README.md) | **Implementación** | [Pruebas](../../../implementation/use-cases/orderReadGrant/README.md#pruebas) |

Diseño: [README](../../../design/use-cases/orderReadGrant/README.md)

## Código

| Elemento | Tipo | Ubicación | Verificado |
| --- | --- | --- | --- |
| `OrderSubscriberService.handlers` | suscriptor | `src/modules/orders/order-subscriber.service.ts:124` | sí |
| `OrderSubscriberService.queueGrant` | suscriptor | `src/modules/orders/order-subscriber.service.ts:141` | sí |
| `IssueReadGrantRunner.run` | ejecutor de trabajos | `src/modules/grants/issue-read-grant.runner.ts:44` | sí |
| `RenditionChoice.lightestWithAudio` | regla | `src/modules/grants/rendition-choice.ts:16` | sí |
| `OrderAnswers.uuidOf` | servicio | `src/modules/orders/order-answers.ts:37` | sí |
| `OrderIdentity.of` | identidad | `src/modules/orders/order-identity.ts:24` | sí |
| `FileManagerWorker.answerExhausted` | trabajador | `src/modules/worker/file-manager.worker.ts:143` | sí |

## Pruebas

| Prueba | Cubre | Ubicación |
| --- | --- | --- |
| "queues one job per issue_read_grant however often it arrives and answers it once, with an address sealed for the requester that works" | flujo principal, A3, RN-016, RN-022 | `tests/integration/orders.spec.ts:132` |
| "chooses the lightest rendition with audio and leaves the address in clear for a requester without a key" | paso 4, paso 5 | `tests/integration/orders.spec.ts:176` |
| "refuses a grant with the reason: no audio, a file that is not there, content that has not arrived" | A4, A5 | `tests/integration/orders.spec.ts:190` |
| "answers an order whose job ran out of attempts, once" | A7, RN-018 | `tests/integration/worker.spec.ts:223` |
| "chooses the lightest rendition with audio: audio-only first, then the smallest size" | paso 4 | `tests/unit/orders.spec.ts:12` |
| "derives the same version 5 uuid for the same order and purpose, and a different one otherwise" | RN-016 | `tests/unit/orders.spec.ts:35` |
| "acts as the signing key when there is one and as the requester otherwise, on every library" | paso 3 | `tests/unit/orders.spec.ts:44` |
| "rejects an altered, unsigned or foreign message when signatures are required, and only the first two when verified" | A1 | `tests/unit/message-security.spec.ts:46` |
| "seals a field for its receiver only, opens it in place, and refuses it moved to another field" | RN-022 | `tests/unit/message-security.spec.ts:71` |
| "describes the orders as the subscriber reads them" | contratos | `tests/contract/asyncapi.spec.ts:62` |
