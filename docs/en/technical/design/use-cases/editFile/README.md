---
id: UC-013
name: editFile
title: Change a file
status: draft
origin: code
sourceOfTruth: code
---

# UC-013 Change a file — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/editFile/README.md) | [Analysis](../../../analysis/use-cases/editFile/README.md) | **Design** | [Implementation](../../../implementation/use-cases/editFile/README.md) | [Tests](../../../implementation/use-cases/editFile/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/editFile/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `FilesController.update`, `batchUpdate` | controller | `src/modules/files/files.controller.ts` |
| `FilesService.update`, `batchUpdate`, `updateMany`, `applyChanges` | service | `src/modules/files/files.service.ts` |
| `TasksController`, `TasksService` | controller, service | `src/modules/tasks/` |
| `BatchRunner` | job runner | `src/modules/worker/runners/batch.runner.ts` |
| `FileUpdateSchema`, `BatchUpdateSchema` | schema | `src/shared/http/api.schemas.ts` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `PATCH /v1/files/{uuid}` | `name`, `folder`, `metadata` | `200` with the file | `400`, `404`, `410 file_deleted` |
| `POST /v1/files/batch/update` | up to 10,000 `items` | `200` with `results`, or `202` with a task | `400` |
| `GET /v1/tasks/{uuid}` | nothing | `200` with status, counters and result | `404` |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `file_manager.file` | read, update |
| `file_manager.folder` | insert |
| `file_manager.task` | insert, update |
| `operations.process_queue` | insert `BATCH_UPDATE` |
| `resilientmq.outbox_events` | insert `file_updated` |
