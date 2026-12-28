---
id: ACT
status: draft
origin: code
sourceOfTruth: code
---

# Actores

| Actor | Tipo | Objetivo | Casos de uso |
| --- | --- | --- | --- |
| Operador | Primario | Hacer funcionar el servicio: registrar bibliotecas y sus credenciales, pedir sincronizaciones y vigilar la salud, la cola y las cifras. Llama con una clave de servicio o un token que tiene `libraries:admin` u `operations:read`. | [UC-001](./use-cases/registerLibrary/README.md), [UC-007](./use-cases/synchroniseLibrary/README.md), [UC-009](./use-cases/operateService/README.md), [UC-021](./use-cases/createKeys/README.md) |
| Aplicación | Primario | Guardar y gestionar archivos: crearlos, leerlos, cambiarlos y borrarlos, mantener sus adjuntos y compartirlos con permisos de lectura. Llama con una clave de servicio o un token que tiene `files:read`, `files:write`, `files:delete`, `attachments:write` o `grants:create`, limitado a algunas bibliotecas o a todas. | [UC-002](./use-cases/uploadFile/README.md), [UC-003](./use-cases/openFiles/README.md), [UC-004](./use-cases/shareFile/README.md), [UC-006](./use-cases/keepAttachments/README.md), [UC-012](./use-cases/openFile/README.md), [UC-013](./use-cases/editFile/README.md), [UC-014](./use-cases/refreshFile/README.md), [UC-015](./use-cases/deleteFile/README.md), [UC-016](./use-cases/openFolders/README.md), [UC-017](./use-cases/createFolder/README.md), [UC-018](./use-cases/deleteFolder/README.md) |
| Otro sistema | Primario | Leer un archivo con la dirección de un permiso de lectura, sin ninguna otra credencial. | [UC-005](./use-cases/readSharedFile/README.md) |
| Proveedor de almacenamiento | Primario | Avisar al servicio, con un aviso firmado, de que un archivo ha cambiado. Como actor secundario, guarda el contenido y responde a cada llamada de los módulos. | [UC-008](./use-cases/receiveProviderNotice/README.md) |
| Servicio que ordena | Primario | Pedir por el bus de mensajes un permiso de lectura o su revocación, o que se guarde o se lea un adjunto, y recibir una respuesta por orden. | [UC-010](./use-cases/orderReadGrant/README.md), [UC-011](./use-cases/orderAttachment/README.md), [UC-019](./use-cases/orderAttachmentContent/README.md), [UC-020](./use-cases/orderGrantRevocation/README.md) |
| Intermediario de mensajes | Secundario | Transporta los eventos que publica el servicio y las órdenes que recibe (RabbitMQ, intercambio de tipo topic `EVENT_EXCHANGE`). | UC-001 a UC-004 y UC-006 a UC-020 |
