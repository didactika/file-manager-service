---
id: IMP
status: draft
origin: code
sourceOfTruth: code
---

# Implementación

Esta carpeta une el modelo con el código. El [mapa del código](./code-map.md) lista cada elemento del modelo y dónde vive; cada caso de uso tiene una tarjeta con su código y sus pruebas.

Las pruebas viven en `tests/`: `unit` para las reglas que no necesitan nada más, `integration` para los procesos contra una base de datos y un intermediario de mensajes reales, `providers` para cada módulo de proveedor contra un emulador, y `contract` para la API HTTP y los mensajes contra `docs/api/openapi.yaml` y `docs/api/asyncapi.yaml`.

| ID | Caso de uso | Tarjeta |
| --- | --- | --- |
| UC-001 | Registrar y mantener una biblioteca | [implementación](./use-cases/registerLibrary/README.md) |
| UC-002 | Subir un archivo | [implementación](./use-cases/uploadFile/README.md) |
| UC-003 | Buscar archivos | [implementación](./use-cases/openFiles/README.md) |
| UC-004 | Compartir un archivo con un permiso de lectura | [implementación](./use-cases/shareFile/README.md) |
| UC-005 | Leer un archivo con un permiso | [implementación](./use-cases/readSharedFile/README.md) |
| UC-006 | Guardar los adjuntos de un archivo | [implementación](./use-cases/keepAttachments/README.md) |
| UC-007 | Sincronizar una biblioteca | [implementación](./use-cases/synchroniseLibrary/README.md) |
| UC-008 | Recibir un aviso del proveedor | [implementación](./use-cases/receiveProviderNotice/README.md) |
| UC-009 | Operar el servicio | [implementación](./use-cases/operateService/README.md) |
| UC-010 | Pedir un permiso de lectura por el bus | [implementación](./use-cases/orderReadGrant/README.md) |
| UC-011 | Pedir un adjunto por el bus | [implementación](./use-cases/orderAttachment/README.md) |
| UC-012 | Leer un archivo | [implementación](./use-cases/openFile/README.md) |
| UC-013 | Cambiar un archivo | [implementación](./use-cases/editFile/README.md) |
| UC-014 | Actualizar un archivo desde su proveedor | [implementación](./use-cases/refreshFile/README.md) |
| UC-015 | Borrar archivos | [implementación](./use-cases/deleteFile/README.md) |
| UC-016 | Listar las carpetas | [implementación](./use-cases/openFolders/README.md) |
| UC-017 | Crear una carpeta | [implementación](./use-cases/createFolder/README.md) |
| UC-018 | Borrar una carpeta | [implementación](./use-cases/deleteFolder/README.md) |
| UC-019 | Pedir por el bus el contenido de un adjunto | [implementación](./use-cases/orderAttachmentContent/README.md) |
| UC-020 | Pedir por el bus la revocación de permisos de lectura | [implementación](./use-cases/orderGrantRevocation/README.md) |
| UC-021 | Crear claves | [implementación](./use-cases/createKeys/README.md) |
