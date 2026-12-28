---
id: ANA
status: draft
origin: code
sourceOfTruth: code
---

# Análisis

## Clases de análisis

![Clases de análisis](./class-diagram.svg)

### Archivos y carpetas

![Clases de análisis: archivos y carpetas](./class-diagram-files.svg)

### Compartición y adjuntos

![Clases de análisis: compartición y adjuntos](./class-diagram-sharing.svg)

### Bibliotecas y operaciones

![Clases de análisis: bibliotecas y operaciones](./class-diagram-libraries.svg)

### Órdenes

![Clases de análisis: órdenes](./class-diagram-orders.svg)

Estereotipos: `<<boundary>>` interfaz, `<<control>>` coordinación, `<<entity>>` información del dominio.

| Clase | Estereotipo | Responsabilidad |
| --- | --- | --- |
| FilesApi, FoldersApi | frontera | Las rutas de archivos, lotes, tareas y carpetas. |
| GrantsApi, AttachmentsApi | frontera | Las rutas de permisos de lectura y de adjuntos. |
| LibrariesApi, OperationsApi | frontera | Las rutas de bibliotecas, cola, métricas y salud. |
| ContentApi, UploadsApi, WebhooksApi | frontera | Las rutas que no necesitan clave: la dirección de un permiso, una subida a través del servicio y los avisos de los proveedores. |
| OrderConsumer | frontera | Recibe las órdenes del bus de mensajes, las comprueba y convierte cada una en un trabajo. |
| CreateKeysCommand | frontera | Lee los argumentos de la orden de claves e imprime. |
| AccessGuard | control | Comprueba la clave o el token, el permiso de la ruta y las bibliotecas que la identidad puede ver, y registra cada rechazo. |
| LibraryController | control | Registra bibliotecas, comprueba sus ajustes y credenciales y las sincroniza. |
| FileController, FolderController | control | Crean, listan, cambian y borran archivos y carpetas, y convierten los lotes grandes en tareas. |
| FileStateController | control | Aplica a un archivo lo que dice un proveedor y publica solo lo que cambió. |
| ReadGrantController | control | Emite, cuenta y revoca permisos de lectura. |
| AttachmentController | control | Escribe los adjuntos con sus condiciones y guarda sus fichas. |
| OrderController | control | Ejecuta una orden una sola vez y escribe su única respuesta. |
| JobController | control | Toma trabajos de la cola, los ejecuta, los reintenta y registra los fallos. |
| ProviderGateway | control | Habla con el proveedor de una biblioteca mediante su módulo, con límites, reintentos y un registro de cada llamada. |
| EventOutbox | control | Escribe cada evento en la transacción de su cambio; un proceso aparte lo publica. |
| CreateKeysController | control | Crea secretos y pares de claves. |
| Library, LibraryCredential, ProviderModule, File, Folder, Upload, Attachment, ReadGrant, Task, Job, Order, Event, DeletionMark, AuditEntry | entidad | La información guardada. |

## Realizaciones de los casos de uso

| ID | Caso de uso | Colaboración |
| --- | --- | --- |
| UC-001 | [Registrar y mantener una biblioteca](./use-cases/registerLibrary/README.md) | [colaboración](./use-cases/registerLibrary/collaboration.svg) |
| UC-002 | [Subir un archivo](./use-cases/uploadFile/README.md) | [colaboración](./use-cases/uploadFile/collaboration.svg) |
| UC-003 | [Buscar archivos](./use-cases/openFiles/README.md) | [colaboración](./use-cases/openFiles/collaboration.svg) |
| UC-004 | [Compartir un archivo con un permiso de lectura](./use-cases/shareFile/README.md) | [colaboración](./use-cases/shareFile/collaboration.svg) |
| UC-005 | [Leer un archivo con un permiso](./use-cases/readSharedFile/README.md) | [colaboración](./use-cases/readSharedFile/collaboration.svg) |
| UC-006 | [Guardar los adjuntos de un archivo](./use-cases/keepAttachments/README.md) | [colaboración](./use-cases/keepAttachments/collaboration.svg) |
| UC-007 | [Sincronizar una biblioteca](./use-cases/synchroniseLibrary/README.md) | [colaboración](./use-cases/synchroniseLibrary/collaboration.svg) |
| UC-008 | [Recibir un aviso del proveedor](./use-cases/receiveProviderNotice/README.md) | [colaboración](./use-cases/receiveProviderNotice/collaboration.svg) |
| UC-009 | [Operar el servicio](./use-cases/operateService/README.md) | [colaboración](./use-cases/operateService/collaboration.svg) |
| UC-010 | [Pedir un permiso de lectura por el bus](./use-cases/orderReadGrant/README.md) | [colaboración](./use-cases/orderReadGrant/collaboration.svg) |
| UC-011 | [Pedir un adjunto por el bus](./use-cases/orderAttachment/README.md) | [colaboración](./use-cases/orderAttachment/collaboration.svg) |
| UC-012 | [Leer un archivo](./use-cases/openFile/README.md) | [colaboración](./use-cases/openFile/collaboration.svg) |
| UC-013 | [Cambiar un archivo](./use-cases/editFile/README.md) | [colaboración](./use-cases/editFile/collaboration.svg) |
| UC-014 | [Actualizar un archivo desde su proveedor](./use-cases/refreshFile/README.md) | [colaboración](./use-cases/refreshFile/collaboration.svg) |
| UC-015 | [Borrar archivos](./use-cases/deleteFile/README.md) | [colaboración](./use-cases/deleteFile/collaboration.svg) |
| UC-016 | [Listar las carpetas](./use-cases/openFolders/README.md) | [colaboración](./use-cases/openFolders/collaboration.svg) |
| UC-017 | [Crear una carpeta](./use-cases/createFolder/README.md) | [colaboración](./use-cases/createFolder/collaboration.svg) |
| UC-018 | [Borrar una carpeta](./use-cases/deleteFolder/README.md) | [colaboración](./use-cases/deleteFolder/collaboration.svg) |
| UC-019 | [Pedir por el bus el contenido de un adjunto](./use-cases/orderAttachmentContent/README.md) | [colaboración](./use-cases/orderAttachmentContent/collaboration.svg) |
| UC-020 | [Pedir por el bus la revocación de permisos de lectura](./use-cases/orderGrantRevocation/README.md) | [colaboración](./use-cases/orderGrantRevocation/collaboration.svg) |
| UC-021 | [Crear claves](./use-cases/createKeys/README.md) | [colaboración](./use-cases/createKeys/collaboration.svg) |
