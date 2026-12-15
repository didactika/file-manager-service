---
id: MAP
status: draft
origin: code
sourceOfTruth: code
---

# Mapa del código

| Elemento del modelo | Tipo | Ubicación en el código | Verificado |
| --- | --- | --- | --- |
| Library, LibraryCredential, File, Folder, Attachment, Upload, ReadGrant, Task | tablas | `src/database/prisma/schemas/file-manager.prisma` | sí |
| Job, registro de llamadas a proveedores, AuditEntry, DeletionMark | tablas | `src/database/prisma/schemas/operations.prisma` | sí |
| Event, Order (buzones de salida y de entrada) | tablas | `src/database/prisma/schemas/resilientmq.prisma` | sí |
| Entornos de ejecución y los módulos que carga cada uno | constante | `src/app.module.ts:16` | sí |
| Variables por entorno de ejecución | carpeta | `src/config/schemas/` | sí |
| Guardián de acceso | clase | `src/modules/auth/auth.guard.ts:20` | sí |
| Claves de servicio | clase | `src/modules/auth/service-key.store.ts:35` | sí |
| Bibliotecas que una identidad puede ver | clase | `src/modules/auth/library-access.ts:12` | sí |
| Entradas de auditoría | clase | `src/modules/audit/audit.service.ts:18` | sí |
| Credenciales cifradas | clase | `src/modules/secrets/secret-store.service.ts:23` | sí |
| Gestor de bibliotecas | clase | `src/modules/libraries/libraries.service.ts:25` | sí |
| Apertura de una biblioteca para una llamada | clase | `src/modules/libraries/library.resolver.ts:18` | sí |
| El nombre de una biblioteca: proveedor e id externo | clase | `src/modules/libraries/library-names.ts:7` | sí |
| Gestor de archivos | clase | `src/modules/files/files.service.ts:37` | sí |
| Guardián del estado del archivo | clase | `src/modules/files/file-state.service.ts:22` | sí |
| Marca de borrado | método | `src/modules/files/file-state.service.ts:129` | sí |
| Carpetas | clase | `src/modules/folders/folders.service.ts:15` | sí |
| Gestor de permisos | clase | `src/modules/grants/grants.service.ts:28` | sí |
| Uso de un permiso, contado en una sola actualización | método | `src/modules/grants/grants.service.ts:135` | sí |
| Gestor de adjuntos | clase | `src/modules/attachments/attachments.service.ts:32` | sí |
| Política de sustitución | método | `src/modules/attachments/attachment-replace-policy.ts:24` | sí |
| Subida a través del servicio | clase | `src/modules/uploads/uploads.service.ts:17` | sí |
| Entrada de avisos | clase | `src/modules/webhooks/webhooks.service.ts:17` | sí |
| Tareas | clase | `src/modules/tasks/tasks.service.ts:16` | sí |
| Núcleo de proveedores | clase | `src/modules/providers/core/storage-provider.ts:26` | sí |
| Núcleo de almacenes de objetos | clase | `src/modules/providers/core/object-store.provider.ts:35` | sí |
| Módulos de proveedor activos | clase | `src/modules/providers/core/provider-registry.ts:17` | sí |
| Límites, reintentos y registro de las llamadas a proveedores | clase | `src/modules/providers/core/provider-calls.service.ts:23` | sí |
| Comprobación de la firma de un aviso | método | `src/modules/providers/bunny/bunny-stream.provider.ts:264` | sí |
| Buzón de salida de eventos | clase | `src/modules/events/event-outbox.ts:20` | sí |
| Publicador | clase | `src/modules/events/event-publisher.service.ts:13` | sí |
| Firmas, comprobaciones y campos sellados de los mensajes | clases | `src/modules/events/security/` | sí |
| Entrada de órdenes | clase | `src/modules/orders/order-subscriber.service.ts:39` | sí |
| Respuestas a las órdenes | clase | `src/modules/orders/order-answers.ts:20` | sí |
| Cola de trabajos: encolar y tomar | métodos | `src/modules/queue/process-queue.service.ts:109`, `src/modules/queue/process-queue.service.ts:204` | sí |
| Resultados, reintentos y concesiones de los trabajos | clase | `src/modules/queue/base.worker.ts:26` | sí |
| Claves de duplicado por tipo de trabajo | clase | `src/modules/queue/process-identity.registry.ts:16` | sí |
| Trabajador | clase | `src/modules/worker/file-manager.worker.ts:44` | sí |
| Ejecutores de avisos, comprobaciones de subida, sincronizaciones, lotes y retención | carpeta | `src/modules/worker/runners/` | sí |
| Ejecutor de una orden de permiso de lectura | clase | `src/modules/grants/issue-read-grant.runner.ts:28` | sí |
| Ejecutor de una orden de adjunto | clase | `src/modules/attachments/store-attachment.runner.ts:29` | sí |
| Cola, métricas y salud | clase | `src/modules/operations/operations.service.ts:16` | sí |
