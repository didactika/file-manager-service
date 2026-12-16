---
id: UC-004
name: shareFile
title: Share a file with a read grant
status: draft
origin: code
sourceOfTruth: code
---

# UC-004 Share a file with a read grant — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/shareFile/README.md) | [Analysis](../../../analysis/use-cases/shareFile/README.md) | **Design** | [Implementation](../../../implementation/use-cases/shareFile/README.md) | [Tests](../../../implementation/use-cases/shareFile/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/shareFile/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `GrantsController.create`, `revoke` | controller | `src/modules/grants/grants.controller.ts` |
| `GrantsService.create`, `renditionsOf`, `issue`, `revoke` | service | `src/modules/grants/grants.service.ts` |
| `StorageProvider.renditions` | provider module | `src/modules/providers/core/storage-provider.ts` |
| `HashUtils.token`, `sha256` | utility | `src/shared/utils/hash.utils.ts` |
| `GrantCreateSchema` | schema | `src/shared/http/api.schemas.ts` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `POST /v1/files/{uuid}/grants` | `rendition`, `expires_in_seconds` (at least 60), `max_uses` (1 to 1,000,000 or null) | `201` with `uuid`, `file_uuid`, `rendition`, `url`, `expires_at`, `max_uses`, `uses` | `400`, `404`, `409 file_not_available`, `502` |
| `DELETE /v1/grants/{uuid}` | none | `204` | `404` |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `file_manager.access_grant` | insert; update `revoked_at` |
| `file_manager.file` | read |
| `operations.audit_log` | insert |
