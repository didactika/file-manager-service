---
id: UC-015
name: deleteFile
title: Delete files
status: draft
origin: code
sourceOfTruth: code
---

# UC-015 Delete files — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/deleteFile/README.md) | [Analysis](../../../analysis/use-cases/deleteFile/README.md) | **Design** | [Implementation](../../../implementation/use-cases/deleteFile/README.md) | [Tests](../../../implementation/use-cases/deleteFile/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/deleteFile/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `FilesController.delete`, `batchDelete` | controller | `src/modules/files/files.controller.ts` |
| `FilesService.delete`, `batchDelete`, `deleteMany` | service | `src/modules/files/files.service.ts` |
| `FileStateService.forget`, `forgetMany`, `mark` | service | `src/modules/files/file-state.service.ts` |
| `ProviderCleanup` | service | `src/modules/files/provider-cleanup.ts` |
| `ProviderObjectRemovalRunner`, `BatchRunner` | job runners | `src/modules/worker/runners/` |
| `BatchDeleteSchema` | schema | `src/shared/http/api.schemas.ts` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `DELETE /v1/files/{uuid}` | nothing | `204` | `404`, `410 file_deleted` |
| `POST /v1/files/batch/delete` | up to 10,000 `uuids` | `200` with `results`, or `202` with a task | `400` |
| `GET /v1/tasks/{uuid}` | nothing | `200` with status, counters and result | `404` |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `file_manager.file` | delete |
| `file_manager.attachment`, `upload`, `access_grant` | deleted with their file, by cascade |
| `operations.deleted_record` | upsert the mark |
| `operations.process_queue` | insert `PROVIDER_OBJECT_DELETION` or `BATCH_DELETE` |
| `resilientmq.outbox_events` | insert `file_deleted` |
