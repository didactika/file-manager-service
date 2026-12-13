---
title: Trazabilidad
summary: Dónde está cada caso de uso y cada regla de negocio en el código, y qué pruebas lo cubren.
order: 10
---

# Trazabilidad

Este documento lleva cada requisito al código que lo implementa y a las pruebas que lo cubren. Los casos de uso y las reglas son los de [Casos de uso](../requirements/use-cases.md).

Las rutas se indican desde `src/modules/` para los módulos, desde `src/` para el resto del código (`config/`, `shared/`, `types/`) y desde `tests/` para las pruebas. Las pruebas de integración se ejecutan contra PostgreSQL, RabbitMQ y servidores reales o simuladores de los proveedores que arranca `tests/compose.yaml` (S3, Google Cloud Storage, Azure, WebDAV), y un sustituto de Bunny (`support/fake-bunny.ts`). Las pruebas de contrato comprueban el servicio con `docs/api/openapi.yaml` y `docs/api/asyncapi.yaml`.

## Casos de uso

| Requisito | Código | Pruebas |
|---|---|---|
| UC-1 Registrar una biblioteca y sus credenciales | `libraries/libraries.service.ts`, `libraries/library.resolver.ts`, `secrets/secret-store.service.ts` | `integration/api-flow.spec.ts`, `integration/worker.spec.ts` (credenciales por referencia) |
| UC-2 Subir un archivo | `files/files.service.ts` (`create`), `uploads/uploads.service.ts`, `worker/runners/upload-verification.runner.ts` | `integration/api-flow.spec.ts`, `integration/worker.spec.ts` ("checks an upload the provider did not announce"), `providers/*.spec.ts` (subidas directas) |
| UC-3 Buscar, cambiar y borrar archivos | `files/files.service.ts`, `folders/folders.service.ts`, `worker/runners/batch.runner.ts`, `tasks/tasks.service.ts` | `integration/api-flow.spec.ts`, `integration/worker.spec.ts` ("runs a large batch as a task…") |
| UC-4 Compartir un archivo con un permiso de lectura | `grants/grants.service.ts`, `grants/grants.controller.ts` | `integration/api-flow.spec.ts`, `contract/openapi.spec.ts` |
| UC-5 Guardar adjuntos | `attachments/attachments.service.ts`, `attachments/attachments.controller.ts` | `integration/api-flow.spec.ts`, `providers/*.spec.ts` |
| UC-6 Sincronizar una biblioteca | `worker/runners/library-sync.runner.ts`, `worker/runners/library-sync-page.runner.ts` | `integration/worker.spec.ts` ("adopts what was created outside…", "answers with the running synchronisation…") |
| UC-7 Recibir un aviso de un proveedor | `webhooks/webhooks.service.ts`, `worker/runners/provider-notification.runner.ts`, `providers/bunny/bunny-stream.provider.ts` (`verifyNotice`) | `integration/worker.spec.ts` ("turns a signed notice of Bunny Stream…"), `providers/bunny.spec.ts` |
| UC-8 Operar el servicio | `operations/*`, `worker/runners/retention.runner.ts`, `worker/file-manager.worker.ts` | `integration/api-flow.spec.ts`, `integration/worker.spec.ts` ("removes what passed its retention…", "publishes notification_generated…") |
| UC-9 Permisos de lectura y adjuntos a través del bus | `orders/order-subscriber.service.ts`, `orders/order-answers.ts`, `orders/order-identity.ts`, `grants/issue-read-grant.runner.ts`, `grants/rendition-choice.ts`, `attachments/store-attachment.runner.ts`, `attachments/attachment-replace-policy.ts`, `events/security/*` | `integration/orders.spec.ts`, `unit/orders.spec.ts`, `unit/message-security.spec.ts`, `contract/asyncapi.spec.ts` |

## Reglas de negocio

| Regla | Código | Pruebas |
|---|---|---|
| BR-1 Identificadores | `files/file.mapper.ts` | `contract/*.spec.ts` |
| BR-2 Bibliotecas ocultas | `auth/library-access.ts` | `integration/api-flow.spec.ts`, `unit/auth.spec.ts` |
| BR-3 Ninguna credencial sale del servicio | `secrets/secret-store.service.ts`, `libraries/libraries.service.ts`, `providers/core/provider.error.ts` | `integration/worker.spec.ts`, `providers/bunny.spec.ts` |
| BR-4 Los eventos van con su cambio | `events/event-outbox.ts` | `integration/publisher.spec.ts`, `contract/asyncapi.spec.ts` |
| BR-5 Pendiente no es borrado | `files/file-state.service.ts` (`apply`), `worker/runners/library-sync-page.runner.ts` (`finish`, que solo elimina archivos `available`) | `integration/worker.spec.ts` |
| BR-6 Idiomas y metadatos | `types/api/api.schemas.ts` | `integration/api-flow.spec.ts` |
| BR-7 Una respuesta por orden | `orders/order-answers.ts`, `queue/process-identity.registry.ts`, `worker/file-manager.worker.ts` (`answerExhausted`) | `integration/orders.spec.ts` ("queues one job per issue_read_grant however often it arrives and answers it once…"), `integration/worker.spec.ts` ("answers an order whose job ran out of attempts, once"), `unit/orders.spec.ts` |
| BR-8 Se conserva el adjunto de una persona | `attachments/attachment-replace-policy.ts`, `attachments/store-attachment.runner.ts` | `integration/orders.spec.ts` ("keeps a caption a person wrote…"), `unit/orders.spec.ts` |
| BR-9 Los archivos borrados siguen borrados | `files/file-state.service.ts` (`mark`), `worker/runners/library-sync-page.runner.ts`, `worker/runners/provider-notification.runner.ts` | `integration/worker.spec.ts` ("…does not bring back deleted files") |

## Cualidades y aspectos transversales

| Requisito | Código | Pruebas |
|---|---|---|
| Todos los proveedores se comportan igual | `providers/core/*` | `support/provider-harness.ts`, `providers/object-stores.spec.ts`, `providers/bunny.spec.ts` |
| Configuración por entorno de ejecución | `config/schemas/*.ts`, `config/environment.validator.ts` | `unit/shared.spec.ts`, `unit/orders.spec.ts` ("needs the broker and the order queue in the subscriber…") |
| Mensajes firmados y sellados | `events/security/*` | `unit/message-security.spec.ts`, `integration/publisher.spec.ts` ("…once, signed"), `integration/orders.spec.ts` ("acts as the key that signed the order…") |
| Cifras de peticiones y de memoria | `tools/bench.mjs` | Se ejecuta a mano; véase [Rendimiento](page:studies/performance) |
