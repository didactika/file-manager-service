---
id: UC-005
name: readSharedFile
title: Read a file with a grant
status: draft
origin: code
sourceOfTruth: code
---

# UC-005 Read a file with a grant — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/readSharedFile/README.md) | [Analysis](../../../analysis/use-cases/readSharedFile/README.md) | **Design** | [Implementation](../../../implementation/use-cases/readSharedFile/README.md) | [Tests](../../../implementation/use-cases/readSharedFile/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/readSharedFile/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `GrantsController.redeem` | controller | `src/modules/grants/grants.controller.ts` |
| `GrantsService.redeem` | service | `src/modules/grants/grants.service.ts` |
| `StorageProvider.signedReadUrl`, `read` | provider module | `src/modules/providers/core/storage-provider.ts` |
| `AuditService.record` | service | `src/modules/audit/audit.service.ts` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `GET /v1/content/{token}` | the token in the address | `302` with `Location`, or `200` with the content | `404`, `410 grant_revoked`, `410 grant_expired`, `410 grant_exhausted`, `502 provider_error` |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `file_manager.access_grant` | update `uses` (conditional), read |
| `operations.audit_log` | insert (`redeem_grant`, result `ok` or the reason) |
