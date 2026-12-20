---
id: UC-010
name: orderReadGrant
title: Order a read grant through the bus
status: draft
origin: code
sourceOfTruth: code
---

# UC-010 Order a read grant through the bus — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/orderReadGrant/README.md) | [Analysis](../../../analysis/use-cases/orderReadGrant/README.md) | [Design](../../../design/use-cases/orderReadGrant/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/orderReadGrant/README.md#tests) |

Design: [README](../../../design/use-cases/orderReadGrant/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `OrderSubscriberService.handlers` | subscriber | `src/modules/orders/order-subscriber.service.ts:136` | yes |
| `OrderSubscriberService.queueGrant` | subscriber | `src/modules/orders/order-subscriber.service.ts:178` | yes |
| `IssueReadGrantRunner.run` | job runner | `src/modules/grants/issue-read-grant.runner.ts:52` | yes |
| `RenditionPicker.lightestWithAudio` | service | `src/modules/grants/rendition-picker.ts:36` | yes |
| `RenditionChoice.withAudio` | rule | `src/modules/grants/rendition-choice.ts:23` | yes |
| `OrderAnswers.uuidOf` | service | `src/modules/orders/order-answers.ts:40` | yes |
| `OrderIdentity.of` | identity | `src/modules/orders/order-identity.ts:32` | yes |
| `FileManagerWorker.answerExhausted` | worker | `src/modules/worker/file-manager.worker.ts:217` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "queues one job per issue_read_grant however often it arrives and answers it once, with an address sealed for the requester that works" | main flow, A3, RN-016, RN-022 | `tests/integration/orders.spec.ts:152` |
| "chooses the lightest rendition with audio and leaves the address in clear for a requester without a key" | step 4, step 5 | `tests/integration/orders.spec.ts:196` |
| "refuses a grant with the reason: no audio, a file that is not there, content that has not arrived" | A4, A5 | `tests/integration/orders.spec.ts:210` |
| "answers an order whose job ran out of attempts, once" | A7, RN-018 | `tests/integration/worker.spec.ts:238` |
| "chooses the lightest rendition with audio: audio-only first, then the smallest size" | step 4 | `tests/unit/orders.spec.ts:14` |
| "is the lightest that can be read, whatever the provider and however the lighter ones fail" | step 4, A8 | `tests/unit/rendition-picker.spec.ts:32` |
| "gives for audio the lightest rendition the pull zone serves, through the API and through the order, signed or not" | step 4, A8 | `tests/integration/grants.spec.ts:98` |
| "derives the same version 5 uuid for the same order and purpose, and a different one otherwise" | RN-016 | `tests/unit/orders.spec.ts:86` |
| "acts as the signing key when there is one and as the requester otherwise, on every library" | step 3 | `tests/unit/orders.spec.ts:95` |
| "rejects an altered, unsigned or foreign message when signatures are required, and only the first two when verified" | A1 | `tests/unit/message-security.spec.ts:46` |
| "seals a field for its receiver only, opens it in place, and refuses it moved to another field" | RN-022 | `tests/unit/message-security.spec.ts:71` |
| "describes the orders as the subscriber reads them" | contracts | `tests/contract/asyncapi.spec.ts:65` |
