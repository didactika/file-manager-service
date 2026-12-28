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
| `LibrariesService.register`, `create`, `update`, `remove`, `setCredentials` | service | `src/modules/libraries/libraries.service.ts` |
| `LibraryNames.of`, `path`, `segments` | utility | `src/modules/libraries/library-names.ts` |
| `RouteLibrary` | decorator | `src/modules/libraries/library.decorators.ts` |
| `ProvidersController` | controller | `src/modules/providers/providers.controller.ts` |
| `ProviderCatalogue.all`, `one` | service | `src/modules/providers/core/provider-catalogue.ts` |
| `ProviderBlock.read`, `place`, `settings`, `ofLibrary` | utility | `src/modules/providers/core/provider-block.ts` |
| `ProviderRegistry.get` | service | `src/modules/providers/core/provider-registry.ts` |
| `StorageProvider.verifyLibrary` | provider module | `src/modules/providers/core/storage-provider.ts` |
| `SecretStore.encrypt`, `resolve` | service | `src/modules/secrets/secret-store.service.ts` |
| `LibraryResolver.find`, `openRow` | service | `src/modules/libraries/library.resolver.ts` |
| `EventOutbox.record` | outbox | `src/modules/events/event-outbox.ts` |
| `LibraryRegistrationSchema`, `LibraryUpdateSchema`, `CredentialsWriteSchema` | schema | `src/shared/http/api.schemas.ts` |

## Sequence

### Registration

![Sequence: registration](./sequence.svg)

### Credentials

![Sequence: credentials](./sequence-credentials.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| `GET /v1/providers`, `GET /v1/providers/{provider}` | none | `200` with each module: its block, its capabilities, the schema of the block of a library and its credentials | `401`, `403`, `404` for an unknown module |
| `GET /v1/libraries`, `GET /v1/libraries/{provider}` | `page`, `limit` | `200` HAL: the libraries the identity may see, of every provider or of one | `401`, `403`, `404` for a provider that is not turned on and has no library |
| `POST /v1/libraries/{provider}` | `name` and the block of the provider (`s3`, `bunny_stream`…) with where the library is and its settings | `201` with the library | `400`, `404`, `409 library_exists`, `422 provider_not_available`, `502 provider_error` |
| `PATCH /v1/libraries/{provider}/{external_id}` | `name`, the block of the provider | `200` with the library | `400`, `404`, `422 library_place_fixed` |
| `DELETE /v1/libraries/{provider}/{external_id}` | none | `204` | `404` |
| `PUT /v1/libraries/{provider}/{external_id}/credentials` | `credentials` by name: a value or `secret:<name>` | `200` with `fields` (name, source, `set_at`, `last4`) | `400`, `404`, `422`, `502 provider_error` |
| Events `library_registered`, `library_updated`, `library_removed` | the change | one row in the outbox | none |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `file_manager.library` | insert, update, delete |
| `file_manager.library_credential` | upsert; deleted with the library |
| `file_manager.file`, `folder` and what hangs from them | deleted with the library, by cascade |
| `resilientmq.outbox_events` | insert |
| `operations.audit_log` | insert |
| `operations.provider_call` | insert (the call that opens the library) |
