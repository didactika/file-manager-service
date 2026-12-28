---
id: UC-014
name: refreshFile
title: Refresh a file from its provider
status: draft
origin: code
sourceOfTruth: code
---

# UC-014 Refresh a file from its provider — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/refreshFile/README.md) | [Analysis](../../../analysis/use-cases/refreshFile/README.md) | **Design** | [Implementation](../../../implementation/use-cases/refreshFile/README.md) | [Tests](../../../implementation/use-cases/refreshFile/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/refreshFile/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `FilesController.refresh` | controller | `src/modules/files/files.controller.ts` |
| `FilesService.refresh` | service | `src/modules/files/files.service.ts` |
| `FileStateService.apply` | service | `src/modules/files/file-state.service.ts` |
| `StorageProvider.stat` | provider module | `src/modules/providers/` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `POST /v1/files/{uuid}/refresh` | nothing | `200` with the file | `404`, `410 file_deleted`, `502` |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `file_manager.file` | read, update or delete |
| `resilientmq.outbox_events` | insert the fact of the change |
