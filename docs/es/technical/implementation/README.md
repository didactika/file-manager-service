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
| UC-003 | Buscar, cambiar y borrar archivos | [implementación](./use-cases/manageFiles/README.md) |
| UC-004 | Compartir un archivo con un permiso de lectura | [implementación](./use-cases/shareFile/README.md) |
| UC-005 | Leer un archivo con un permiso | [implementación](./use-cases/readSharedFile/README.md) |
| UC-006 | Guardar los adjuntos de un archivo | [implementación](./use-cases/keepAttachments/README.md) |
| UC-007 | Sincronizar una biblioteca | [implementación](./use-cases/synchroniseLibrary/README.md) |
| UC-008 | Recibir un aviso del proveedor | [implementación](./use-cases/receiveProviderNotice/README.md) |
| UC-009 | Operar el servicio | [implementación](./use-cases/operateService/README.md) |
| UC-010 | Pedir un permiso de lectura por el bus | [implementación](./use-cases/orderReadGrant/README.md) |
| UC-011 | Pedir un adjunto por el bus | [implementación](./use-cases/orderAttachment/README.md) |
