---
id: UC-017
name: createFolder
title: Create a folder
status: draft
origin: code
sourceOfTruth: code
---

# UC-017 Create a folder — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/createFolder/README.md) | [Analysis](../../../analysis/use-cases/createFolder/README.md) | **Design** | [Implementation](../../../implementation/use-cases/createFolder/README.md) | [Tests](../../../implementation/use-cases/createFolder/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/createFolder/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `FoldersController.create` | controller | `src/modules/folders/folders.controller.ts` |
| `FoldersService.create` | service | `src/modules/folders/folders.service.ts` |
| `FolderCreateSchema` | schema | `src/shared/http/api.schemas.ts` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `POST /v1/libraries/{provider}/{external_id}/folders` | `path` | `201` with `path` and `files` | `400`, `404` |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `file_manager.folder` | insert |
| `operations.audit_log` | insert |
