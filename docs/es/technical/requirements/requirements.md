---
id: RQ
status: draft
origin: code
sourceOfTruth: code
---

# Catálogo de requisitos

## Funcionales

| ID | Requisito | Prioridad | Origen | Casos de uso |
| --- | --- | --- | --- | --- |
| RF-001 | Un operador puede listar los módulos de proveedor del despliegue, cada uno con el esquema de su bloque, registrar una biblioteca de un módulo activo, nombrada por su proveedor y por lo que la identifica ahí y con ajustes que el módulo comprueba, listar las bibliotecas de todos los proveedores o de uno, cambiar su nombre o sus ajustes, y quitarla mientras su contenido sigue en el proveedor. | Debe | `ProviderCatalogue`, `LibrariesService.register`, `update`, `remove` | UC-001 |
| RF-002 | Un operador puede fijar y rotar las credenciales de una biblioteca, como valores o como referencias a secretos montados; se comprueban en el proveedor antes de guardarse y nunca se devuelven. | Debe | `LibrariesService.setCredentials`, `SecretStore` | UC-001 |
| RF-003 | Una aplicación puede crear un archivo y recibir un permiso para subir su contenido directamente al proveedor, una dirección del servicio cuando el módulo no puede firmar, o hacer que el proveedor lo copie desde una dirección HTTPS. | Debe | `FilesService.create`, `UploadsService.receive` | UC-002 |
| RF-004 | Un archivo pasa a estar disponible solo cuando el proveedor tiene su contenido, lo que se sabe por una subida a través del servicio, un aviso del proveedor o una comprobación repetida cada pocos segundos mientras el archivo es nuevo y más espaciada después. | Debe | `FileStateService.apply`, `UploadVerificationRunner` | UC-002, UC-008 |
| RF-005 | Una aplicación puede listar archivos con filtros y páginas, leerlos, cambiar su nombre, carpeta y metadatos, volver a leer su estado en el proveedor y borrarlos, de uno en uno o hasta 10 000 a la vez. | Debe | `FilesService`, `BatchRunner`, `TasksService` | UC-003, UC-012 a UC-015 |
| RF-006 | Una aplicación puede listar, crear y borrar carpetas de una biblioteca; una carpeta que contiene archivos no se borra. | Debería | `FoldersService` | UC-016, UC-017, UC-018 |
| RF-007 | Una aplicación puede emitir un permiso de lectura para una variante de un archivo disponible, con una caducidad y un número de usos, y revocarlo. | Debe | `GrantsService.create`, `revoke` | UC-004 |
| RF-008 | Quien tenga la dirección de un permiso válido puede leer el archivo: se le redirige a una dirección que el proveedor firmó para unos minutos, o el servicio le sirve el contenido cuando el módulo no puede firmar. | Debe | `GrantsService.redeem` | UC-005 |
| RF-009 | Una aplicación puede guardar, listar, leer y borrar los adjuntos de un archivo, de uno en uno con condiciones de escritura o hasta 64 a la vez. | Debe | `AttachmentsService` | UC-006 |
| RF-010 | Un operador puede sincronizar una biblioteca con su proveedor: se adoptan los archivos creados fuera, se ajustan los conocidos y se quitan los disponibles que faltan. | Debería | `LibrariesService.synchronise`, `LibrarySyncPageRunner` | UC-007 |
| RF-011 | El servicio recibe avisos firmados de los proveedores y aplica el estado que lee en el proveedor. | Debería | `WebhooksService`, `ProviderNotificationRunner` | UC-008 |
| RF-012 | Un operador puede leer la salud, la cola y las cifras de la última hora; los trabajos fallidos se anuncian con `notification_generated` y los registros de operación se borran al cumplir su retención. | Debe | `OperationsService`, `FileManagerWorker`, `RetentionRunner` | UC-009 |
| RF-013 | Otro servicio puede pedir un permiso de lectura con la orden `issue_read_grant` y recibe una respuesta, `read_grant_issued` o `read_grant_refused`. | Debería | `OrderSubscriberService`, `IssueReadGrantRunner` | UC-010 |
| RF-014 | Otro servicio puede pedir que se guarde un adjunto con la orden `store_attachment`, indicando si se puede sustituir uno existente, y recibe una respuesta, `attachment_stored` o `attachment_refused`. | Debería | `OrderSubscriberService`, `StoreAttachmentRunner` | UC-011 |
| RF-015 | Cada cambio de una biblioteca, un archivo o un adjunto se publica como evento en el intermediario de mensajes, con el cambio. | Debe | `EventOutbox`, `EventPublisherService` | UC-001, UC-002, UC-006 a UC-008, UC-013 a UC-015 |
| RF-016 | Otro servicio puede pedir el contenido de un adjunto con la orden `read_attachment` y recibe una respuesta, `attachment_read` o `attachment_read_refused`. | Debería | `OrderSubscriberService`, `ReadAttachmentRunner` | UC-019 |
| RF-017 | Otro servicio puede revocar los permisos que obtuvieron sus órdenes con la orden `revoke_read_grant` y recibe una respuesta, `read_grant_revoked` o `read_grant_revocation_refused`. | Debería | `OrderSubscriberService`, `RevokeReadGrantRunner` | UC-020 |
| RF-018 | Un operador puede crear una clave de servicio y las claves que firman y sellan mensajes con una orden de consola que no guarda nada. | Debe | `main.keys` | UC-021 |

## No funcionales

| ID | Atributo de calidad | Requisito | Medida | Prioridad |
| --- | --- | --- | --- | --- |
| RNF-001 | Ancho de banda | Ningún byte de contenido pasa por el servicio cuando el módulo puede firmar. | Subidas firmadas para `s3`, `gcs`, `azure-blob` y `bunny-stream`; lecturas firmadas también para `bunny-storage`; `capabilities` de cada módulo | Debe |
| RNF-002 | Memoria | El contenido que sí pasa por el servicio se transmite en flujo, nunca se guarda entero en memoria ni en disco. | Un flujo con contador detiene una subida que supera `PROXY_UPLOAD_MAX_BYTES`; 61 MiB más que los 282 MiB en reposo para un flujo de 1 GiB, medido en un portátil ([Rendimiento](page:studies/performance)) | Debe |
| RNF-003 | Latencia | Leer un registro del servicio responde rápido bajo carga. | 9 ms en el p95 para un archivo con 16 clientes, medido en un portátil ([Rendimiento](page:studies/performance)) | Debería |
| RNF-004 | Seguridad | Las credenciales de los proveedores nunca salen del servicio y se guardan cifradas; los tokens de permisos y subidas se guardan como huellas. | AES-256-GCM con una clave maestra de 32 bytes fuera de la base de datos; SHA-256 de los tokens; claves de servicio como huellas Argon2id en el fichero de claves | Debe |
| RNF-005 | Seguridad | Cada ruta exige una credencial con el permiso de la ruta, salvo la salud, la lectura con permiso, las subidas a través del servicio y los avisos firmados de los proveedores. | `AuthGuard` con `RequireScope` en cada ruta y `PublicRoute` en cinco; los rechazos se escriben en `operations.audit_log` | Debe |
| RNF-006 | Seguridad | Las peticiones se limitan por identidad, y las autenticaciones fallidas y las peticiones sin credencial por dirección. | `RATE_LIMIT_PER_MINUTE` (600 por defecto), contadas por el guardián de la API una vez comprobada la credencial | Debería |
| RNF-007 | Seguridad | Se puede exigir que las órdenes estén firmadas por claves de confianza, y que las direcciones de las respuestas vayan selladas para quien las pidió. | Firmas Ed25519 comprobadas por `MessageGuard` según `EVENT_SIGNATURE_CHECK`; sellado X25519 y AES-256-GCM con `FieldSealer` | Debería |
| RNF-008 | Integridad | Un evento se publica si y solo si su cambio se guardó. | Eventos escritos en `resilientmq.outbox_events` dentro de la transacción del cambio | Debe |
| RNF-009 | Corrección | Todos los módulos de proveedor se comportan igual. | Una batería común que se ejecuta contra servidores reales o simuladores de S3, Google Cloud Storage, Azure, WebDAV y un sustituto de Bunny | Debe |
| RNF-010 | Portabilidad | Cada proceso carga solo sus módulos y valida solo las variables que lee; el servicio funciona con Docker, Compose o Kubernetes. | `RUNTIME_NAME` y un esquema Zod por grupo de variables; manifiestos en `etc/compose` y `etc/kubernetes` | Debe |

## Reglas de negocio

Las reglas viven en el [diccionario del modelo de dominio](../domain/README.md#reglas-de-negocio). Las que cambian el comportamiento se repiten aquí con su ID.
