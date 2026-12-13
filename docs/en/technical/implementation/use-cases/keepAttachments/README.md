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
| `AttachmentsController` | controller | `src/modules/attachments/attachments.controller.ts:13` | yes |
| `AttachmentsService.put` | service | `src/modules/attachments/attachments.service.ts:105` | yes |
| `AttachmentsService.batch` | service | `src/modules/attachments/attachments.service.ts:162` | yes |
| `AttachmentsService.delete` | service | `src/modules/attachments/attachments.service.ts:202` | yes |
| `AttachmentsService.conditionHolds` | service | `src/modules/attachments/attachments.service.ts:228` | yes |
| `AttachmentsService.write` | service | `src/modules/attachments/attachments.service.ts:245` | yes |
| `ATTACHMENT_MAX_BYTES` | constant | `src/modules/attachments/attachments.service.ts:21` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "stores attachments with conditions and serves their sheet or their content" | main flow, A1, RN-011 | `tests/integration/api-flow.spec.ts:170` |
| "stores a batch of attachments and reports the items whose condition fails" | A2 | `tests/integration/api-flow.spec.ts:190` |
| "lists the attachments of one kind, all in one answer" | step 5 | `tests/integration/api-flow.spec.ts:201` |
| "keeps captions as attachments and refuses other kinds" | A4 | `tests/providers/bunny.spec.ts:83` |
| "writes, reads, describes and deletes a file with its attachments" | steps 2, 5, 6 | `tests/support/provider-harness.ts:55` |
