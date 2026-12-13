---
id: UC-001
name: registerLibrary
title: Registrar y mantener una biblioteca
status: draft
origin: code
sourceOfTruth: code
---

# UC-001 Registrar y mantener una biblioteca — realización del diseño

| Resumen | Requisitos | Análisis | Diseño | Implementación | Pruebas |
| --- | --- | --- | --- | --- | --- |
| [Casos de uso](../../../requirements/use-case-overview.svg) | [Requisitos](../../../requirements/use-cases/registerLibrary/README.md) | [Análisis](../../../analysis/use-cases/registerLibrary/README.md) | **Diseño** | [Implementación](../../../implementation/use-cases/registerLibrary/README.md) | [Pruebas](../../../implementation/use-cases/registerLibrary/README.md#pruebas) |

Análisis: [README](../../../analysis/use-cases/registerLibrary/README.md)

## Elementos

| Elemento de diseño | Tipo | Código |
| --- | --- | --- |
| `LibrariesController` | controlador | `src/modules/libraries/libraries.controller.ts` |
| `LibrariesService.listProviders`, `register`, `update`, `remove`, `setCredentials` | servicio | `src/modules/libraries/libraries.service.ts` |
| `ProviderRegistry.get` | servicio | `src/modules/providers/core/provider-registry.ts` |
| `StorageProvider.verifyLibrary` | módulo de proveedor | `src/modules/providers/core/storage-provider.ts` |
| `SecretStore.encrypt`, `resolve` | servicio | `src/modules/secrets/secret-store.service.ts` |
| `LibraryResolver.find`, `openRow` | servicio | `src/modules/libraries/library.resolver.ts` |
| `EventOutbox.record` | bandeja de salida | `src/modules/events/event-outbox.ts` |
| `LibraryRegistrationSchema`, `LibraryUpdateSchema`, `CredentialsWriteSchema` | esquema | `src/types/api/api.schemas.ts` |

## Secuencia

![Secuencia](./sequence.svg)

## Contratos

| Operación | Entrada | Salida | Errores |
| --- | --- | --- | --- |
| `GET /v1/providers` | nada | `200` con cada módulo, sus capacidades y credenciales | `401`, `403` |
| `POST /v1/libraries` | `provider`, `external_id`, `name`, `settings` | `201` con la biblioteca | `400`, `409 library_exists`, `422 provider_not_available`, `502 provider_error` |
| `PATCH /v1/libraries/{library}` | `name`, `settings` | `200` con la biblioteca | `400`, `404` |
| `DELETE /v1/libraries/{library}` | nada | `204` | `404` |
| `PUT /v1/libraries/{library}/credentials` | `credentials` por nombre: un valor o `secret:<name>` | `200` con `fields` (nombre, origen, `set_at`, `last4`) | `400`, `404`, `422`, `502 provider_error` |
| Eventos `library_registered`, `library_updated`, `library_removed` | el cambio | una fila en la bandeja de salida | ninguno |

## Datos que toca

| Tabla o entidad | Operación |
| --- | --- |
| `file_manager.library` | inserción, actualización, borrado |
| `file_manager.library_credential` | inserción o actualización; se borra con la biblioteca |
| `file_manager.file`, `folder` y lo que cuelga de ellos | se borran con la biblioteca, en cascada |
| `resilientmq.outbox_events` | inserción |
| `operations.audit_log` | inserción |
| `operations.webservice_log` | inserción (la llamada que abre la biblioteca) |
