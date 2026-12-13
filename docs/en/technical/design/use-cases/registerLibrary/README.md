---
id: UC-001
name: registerLibrary
title: Register and maintain a library
status: draft
origin: code
sourceOfTruth: code
---

# UC-001 Register and maintain a library — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/registerLibrary/README.md) | [Analysis](../../../analysis/use-cases/registerLibrary/README.md) | **Design** | [Implementation](../../../implementation/use-cases/registerLibrary/README.md) | [Tests](../../../implementation/use-cases/registerLibrary/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/registerLibrary/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `LibrariesController` | controller | `src/modules/libraries/libraries.controller.ts` |
| `LibrariesService.listProviders`, `register`, `update`, `remove`, `setCredentials` | service | `src/modules/libraries/libraries.service.ts` |
| `ProviderRegistry.get` | service | `src/modules/providers/core/provider-registry.ts` |
| `StorageProvider.verifyLibrary` | provider module | `src/modules/providers/core/storage-provider.ts` |
| `SecretStore.encrypt`, `resolve` | service | `src/modules/secrets/secret-store.service.ts` |
| `LibraryResolver.find`, `openRow` | service | `src/modules/libraries/library.resolver.ts` |
| `EventOutbox.record` | outbox | `src/modules/events/event-outbox.ts` |
| `LibraryRegistrationSchema`, `LibraryUpdateSchema`, `CredentialsWriteSchema` | schema | `src/types/api/api.schemas.ts` |

## Sequence

![Sequence](./sequence.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `GET /v1/providers` | none | `200` with each module, its capabilities and credentials | `401`, `403` |
| `POST /v1/libraries` | `provider`, `external_id`, `name`, `settings` | `201` with the library | `400`, `409 library_exists`, `422 provider_not_available`, `502 provider_error` |
| `PATCH /v1/libraries/{library}` | `name`, `settings` | `200` with the library | `400`, `404` |
| `DELETE /v1/libraries/{library}` | none | `204` | `404` |
| `PUT /v1/libraries/{library}/credentials` | `credentials` by name: a value or `secret:<name>` | `200` with `fields` (name, source, `set_at`, `last4`) | `400`, `404`, `422`, `502 provider_error` |
| Events `library_registered`, `library_updated`, `library_removed` | the change | one row in the outbox | none |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `file_manager.library` | insert, update, delete |
| `file_manager.library_credential` | upsert; deleted with the library |
| `file_manager.file`, `folder` and what hangs from them | deleted with the library, by cascade |
| `resilientmq.outbox_events` | insert |
| `operations.audit_log` | insert |
| `operations.webservice_log` | insert (the call that opens the library) |
