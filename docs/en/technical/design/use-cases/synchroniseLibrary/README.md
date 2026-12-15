---
id: UC-007
name: synchroniseLibrary
title: Synchronise a library
status: draft
origin: code
sourceOfTruth: code
---

# UC-007 Synchronise a library — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/synchroniseLibrary/README.md) | [Analysis](../../../analysis/use-cases/synchroniseLibrary/README.md) | **Design** | [Implementation](../../../implementation/use-cases/synchroniseLibrary/README.md) | [Tests](../../../implementation/use-cases/synchroniseLibrary/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/synchroniseLibrary/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `LibrariesService.synchronise` | service | `src/modules/libraries/libraries.service.ts` |
| `LibrarySyncRunner` | job runner | `src/modules/worker/runners/library-sync.runner.ts` |
| `LibrarySyncPageRunner.run`, `applyPage`, `adopt`, `finish` | job runner | `src/modules/worker/runners/library-sync-page.runner.ts` |
| `StorageProvider.list` | provider module | `src/modules/providers/core/storage-provider.ts` |
| `FileStateService.apply`, `forget` | service | `src/modules/files/file-state.service.ts` |
| `TasksService.create`, `start`, `progress`, `finish` | service | `src/modules/tasks/tasks.service.ts` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `POST /v1/libraries/{provider}/{external_id}/sync` | none | `202` with the task | `404`, `501 not_supported` |
| `GET /v1/tasks/{uuid}` | none | `200` with `status`, `total`, `done`, `failed`, `result` | `404` |
| Event `library_synchronised` | the library, the task, the counts | one row in the outbox | none |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `file_manager.task` | insert, update |
| `file_manager.file` | insert, update `synced_at`, delete |
| `file_manager.attachment` | insert the ones not known |
| `operations.deleted_record` | read; upsert for removed files |
| `operations.process_queue` | insert `LIBRARY_SYNC`, `LIBRARY_SYNC_PAGE` |
| `resilientmq.outbox_events` | insert |
