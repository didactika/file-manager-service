---
id: UC-012
name: openFile
title: Read a file
status: draft
origin: code
sourceOfTruth: code
---

# UC-012 Read a file — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/openFile/README.md) | [Analysis](../../../analysis/use-cases/openFile/README.md) | **Design** | [Implementation](../../../implementation/use-cases/openFile/README.md) | [Tests](../../../implementation/use-cases/openFile/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/openFile/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `FilesController.get`, `batchGet` | controller | `src/modules/files/files.controller.ts` |
| `FilesService.get`, `batchGet`, `find` | service | `src/modules/files/files.service.ts` |
| `FileStateService.wasDeleted` | service | `src/modules/files/file-state.service.ts` |
| `IncludeQuerySchema`, `BatchGetSchema` | schema | `src/shared/http/api.schemas.ts` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `GET /v1/files/{uuid}` | `uuid`, `include` | `200` with the file | `400`, `404`, `410 file_deleted` |
| `POST /v1/files/batch/get` | up to 500 `uuids`, `include` | `200`: `items`, `not_found` | `400` |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `file_manager.file`, `attachment` | read |
| `operations.deleted_record` | read, when there is no file |
