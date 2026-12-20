---
id: UC-006
name: keepAttachments
title: Keep attachments of a file
status: draft
origin: code
sourceOfTruth: code
---

# UC-006 Keep attachments of a file — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/keepAttachments/README.md) | [Analysis](../../../analysis/use-cases/keepAttachments/README.md) | [Design](../../../design/use-cases/keepAttachments/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/keepAttachments/README.md#tests) |

Design: [README](../../../design/use-cases/keepAttachments/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `AttachmentsController` | controller | `src/modules/attachments/attachments.controller.ts:17` | yes |
| `AttachmentsService.put` | service | `src/modules/attachments/attachments.service.ts:158` | yes |
| `AttachmentsService.batch` | service | `src/modules/attachments/attachments.service.ts:216` | yes |
| `AttachmentsService.delete` | service | `src/modules/attachments/attachments.service.ts:253` | yes |
| `AttachmentsService.conditionHolds` | service | `src/modules/attachments/attachments.service.ts:284` | yes |
| `AttachmentsService.write` | service | `src/modules/attachments/attachments.service.ts:315` | yes |
| `ATTACHMENT_MAX_BYTES` | constant | `src/modules/attachments/attachments.service.ts:26` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "stores attachments with conditions and serves their sheet or their content" | main flow, A1, RN-011 | `tests/integration/api-flow.spec.ts:386` |
| "stores a batch of attachments and reports the items whose condition fails" | A2 | `tests/integration/api-flow.spec.ts:406` |
| "lists the attachments of one kind in a HAL page" | step 5 | `tests/integration/api-flow.spec.ts:417` |
| "keeps captions as attachments and refuses other kinds" | A4 | `tests/providers/bunny.spec.ts:141` |
| "writes, reads, describes and deletes a file with its attachments" | steps 2, 5, 6 | `tests/support/provider-harness.ts:57` |
