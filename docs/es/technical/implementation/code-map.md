---
id: MAP
status: draft
origin: code
sourceOfTruth: code
---

# Mapa del código

| Elemento del modelo | Tipo | Ubicación en el código | Verificado |
| --- | --- | --- | --- |
| Biblioteca, Credencial de biblioteca, Archivo, Carpeta, Adjunto, Subida, Permiso de lectura, Tarea | tablas | `src/database/prisma/schemas/file-manager.prisma` | sí |
| Job, registro de llamadas a proveedores, AuditEntry, DeletionMark | tablas | `src/database/prisma/schemas/operations.prisma` | sí |
| Event, Order (bandejas de salida y de entrada) | tablas | `src/database/prisma/schemas/resilientmq.prisma` | sí |
| Entornos de ejecución y los módulos que carga cada uno | constante | `src/app.module.ts:16` | sí |
| Variables por entorno de ejecución | carpeta | `src/config/schemas/` | sí |
| Guardián de acceso | clase | `src/modules/auth/auth.guard.ts:20` | sí |
| Claves de servicio | clase | `src/modules/auth/service-key.store.ts:35` | sí |
| Bibliotecas que una identidad puede ver | clase | `src/modules/auth/library-access.ts:12` | sí |
| Entradas de auditoría | clase | `src/modules/audit/audit.service.ts:18` | sí |
| Credenciales cifradas | clase | `src/modules/secrets/secret-store.service.ts:23` | sí |
| Gestor de bibliotecas | clase | `src/modules/libraries/libraries.service.ts:26` | sí |
| Apertura de una biblioteca para una llamada | clase | `src/modules/libraries/library.resolver.ts:27` | sí |
| El nombre de una biblioteca: proveedor e id externo | clase | `src/modules/libraries/library-names.ts:7` | sí |
| Gestor de archivos | clase | `src/modules/files/files.service.ts:45` | sí |
| Guardián del estado del archivo | clase | `src/modules/files/file-state.service.ts:40` | sí |
| Marca de borrado | método | `src/modules/files/file-state.service.ts:249` | sí |
| Carpetas | clase | `src/modules/folders/folders.service.ts:15` | sí |
| Gestor de permisos | clase | `src/modules/grants/grants.service.ts:50` | sí |
| Uso de un permiso, contado en una sola actualización | método | `src/modules/grants/grants.service.ts:231` | sí |
| Gestor de adjuntos | clase | `src/modules/attachments/attachments.service.ts:44` | sí |
| Política de sustitución | método | `src/modules/attachments/attachment-replace-policy.ts:24` | sí |
| Subida a través del servicio | clase | `src/modules/uploads/uploads.service.ts:26` | sí |
| Entrada de avisos | clase | `src/modules/webhooks/webhooks.service.ts:23` | sí |
| Reloj de la base de datos | clase | `src/database/database-clock.ts:9` | sí |
| Variantes guardadas por archivo | clase | `src/modules/files/renditions-cache.ts:19` | sí |
| Vigilancia de una lectura transmitida | clase | `src/modules/grants/grant-stream-watch.ts:15` | sí |
| Plazo de las llamadas a los proveedores | clase | `src/modules/providers/core/provider-call-deadline.ts:12` | sí |
| Bibliotecas de cada solicitante de órdenes | clase | `src/modules/orders/order-access.ts:17` | sí |
| Tareas | clase | `src/modules/tasks/tasks.service.ts:21` | sí |
| Núcleo de proveedores | clase | `src/modules/providers/core/storage-provider.ts:26` | sí |
| Núcleo de almacenes de objetos | clase | `src/modules/providers/core/object-store.provider.ts:35` | sí |
| Módulos de proveedor activos | clase | `src/modules/providers/core/provider-registry.ts:17` | sí |
| Límites, reintentos y registro de las llamadas a proveedores | clase | `src/modules/providers/core/provider-calls.service.ts:34` | sí |
| Comprobación de la firma de un aviso | método | `src/modules/providers/bunny/bunny-stream.provider.ts:334` | sí |
| Bandeja de salida de eventos | clase | `src/modules/events/event-outbox.ts:20` | sí |
| Publisher | clase | `src/modules/events/event-publisher.service.ts:15` | sí |
| Firmas, comprobaciones y campos sellados de los mensajes | clases | `src/modules/events/security/` | sí |
| Entrada de órdenes | clase | `src/modules/orders/order-subscriber.service.ts:44` | sí |
| Respuestas a las órdenes | clase | `src/modules/orders/order-answers.ts:24` | sí |
| Cola de trabajos: encolar y tomar | métodos | `src/modules/queue/process-queue.service.ts:116`, `src/modules/queue/process-queue.service.ts:211` | sí |
| Resultados, reintentos y bloqueos de los trabajos | clase | `src/modules/queue/base.worker.ts:26` | sí |
| Claves de duplicado por tipo de trabajo | clase | `src/modules/queue/process-identity.registry.ts:16` | sí |
| Worker | clase | `src/modules/worker/file-manager.worker.ts:56` | sí |
| Ejecutores de avisos, comprobaciones de subida, sincronizaciones, lotes y retención | carpeta | `src/modules/worker/runners/` | sí |
| Ejecutor de una orden de permiso de lectura | clase | `src/modules/grants/issue-read-grant.runner.ts:34` | sí |
| Ejecutor de una orden de adjunto | clase | `src/modules/attachments/store-attachment.runner.ts:29` | sí |
| Ejecutor de una orden de lectura de adjunto | clase | `src/modules/attachments/read-attachment.runner.ts:31` | sí |
| Ejecutor de una orden de revocación | clase | `src/modules/grants/revoke-read-grant.runner.ts:26` | sí |
| Retirada del proveedor de lo que no es de ningún archivo | clase | `src/modules/files/provider-cleanup.ts:28` | sí |
| Programador de sincronizaciones | clase | `src/modules/worker/library-sync.scheduler.ts:28` | sí |
| Cola, métricas y salud | clase | `src/modules/operations/operations.service.ts:16` | sí |
