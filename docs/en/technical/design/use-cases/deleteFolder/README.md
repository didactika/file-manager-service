---
id: UC-018
name: deleteFolder
title: Delete a folder
status: draft
origin: code
sourceOfTruth: code
---

# UC-018 Delete a folder — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/deleteFolder/README.md) | [Analysis](../../../analysis/use-cases/deleteFolder/README.md) | **Design** | [Implementation](../../../implementation/use-cases/deleteFolder/README.md) | [Tests](../../../implementation/use-cases/deleteFolder/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/deleteFolder/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `FoldersController.delete` | controller | `src/modules/folders/folders.controller.ts` |
| `FoldersService.delete` | service | `src/modules/folders/folders.service.ts` |
| `FolderDeleteQuerySchema` | schema | `src/shared/http/api.schemas.ts` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `DELETE /v1/libraries/{provider}/{external_id}/folders` | `path` | `204` | `400`, `404`, `409 folder_not_empty` |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `file_manager.file` | read |
| `file_manager.folder` | delete |
| `operations.audit_log` | insert |
