---
id: UC-006
name: keepAttachments
title: Keep attachments of a file
status: draft
origin: code
sourceOfTruth: code
---

# UC-006 Keep attachments of a file — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/keepAttachments/README.md) | [Analysis](../../../analysis/use-cases/keepAttachments/README.md) | **Design** | [Implementation](../../../implementation/use-cases/keepAttachments/README.md) | [Tests](../../../implementation/use-cases/keepAttachments/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/keepAttachments/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `AttachmentsController` | controller | `src/modules/attachments/attachments.controller.ts` |
| `AttachmentsService.list`, `get`, `content`, `put`, `batch`, `delete` | service | `src/modules/attachments/attachments.service.ts` |
| `AttachmentsService.write`, `conditionHolds` | service | `src/modules/attachments/attachments.service.ts` |
| `StorageProvider.putAttachment`, `readAttachment`, `removeAttachment` | provider module | `src/modules/providers/core/storage-provider.ts` |
| `AttachmentWriteSchema`, `AttachmentBatchSchema`, `AttachmentName` | schema | `src/shared/http/api.schemas.ts` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `GET /v1/files/{uuid}/attachments` | `kind` | `200` with the sheets | `404` |
| `GET /v1/files/{uuid}/attachments/{kind}/{key}` | `Accept` | `200` with the sheet or the content, `ETag` | `404`, `502` |
| `PUT /v1/files/{uuid}/attachments/{kind}/{key}` | `media_type`, `content`, `encoding`, `label`, `language`, `origin`; `If-Match` or `If-None-Match: *` | `201` or `200` with the sheet, `ETag` | `400`, `404`, `412`, `422`, `501`, `502` |
| `POST /v1/files/{uuid}/attachments/batch` | up to 64 `items`, each with `if_match` or `if_none_match` | `200` with `stored` or `precondition_failed` per item | `400`, `404`, `422`, `501`, `502` |
| `DELETE /v1/files/{uuid}/attachments/{kind}/{key}` | `If-Match` | `204` | `404`, `412`, `502` |
| Events `attachment_stored`, `attachment_removed` | the file and the attachment | rows in the outbox | none |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `file_manager.attachment` | read, upsert, delete |
| `file_manager.file` | read |
| `resilientmq.outbox_events` | insert |
| `operations.audit_log` | insert |
