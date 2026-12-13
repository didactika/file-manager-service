---
id: ACT
status: draft
origin: code
sourceOfTruth: code
---

# Actores

| Actor | Tipo | Objetivo | Casos de uso |
| --- | --- | --- | --- |
| Operador | Primario | Hacer funcionar el servicio: registrar bibliotecas y sus credenciales, pedir sincronizaciones y vigilar la salud, la cola y las cifras. Llama con una clave de servicio o un token que tiene `libraries:admin` u `operations:read`. | [UC-001](./use-cases/registerLibrary/README.md), [UC-007](./use-cases/synchroniseLibrary/README.md), [UC-009](./use-cases/operateService/README.md) |
| Aplicación | Primario | Guardar y gestionar archivos: crearlos, leerlos, cambiarlos y borrarlos, mantener sus adjuntos y compartirlos con permisos de lectura. Llama con una clave de servicio o un token que tiene `files:read`, `files:write`, `files:delete`, `attachments:write` o `grants:create`, limitado a algunas bibliotecas o a todas. | [UC-002](./use-cases/uploadFile/README.md), [UC-003](./use-cases/manageFiles/README.md), [UC-004](./use-cases/shareFile/README.md), [UC-006](./use-cases/keepAttachments/README.md) |
| Otro sistema | Primario | Leer un archivo con la dirección de un permiso de lectura, sin ninguna otra credencial. | [UC-005](./use-cases/readSharedFile/README.md) |
| Proveedor de almacenamiento | Primario | Avisar al servicio, con un aviso firmado, de que un archivo ha cambiado. Como actor secundario, guarda el contenido y responde a cada llamada de los módulos. | [UC-008](./use-cases/receiveProviderNotice/README.md) |
| Servicio solicitante | Primario | Pedir por el bus de mensajes un permiso de lectura o que se guarde un adjunto, y recibir una respuesta por orden. | [UC-010](./use-cases/orderReadGrant/README.md), [UC-011](./use-cases/orderAttachment/README.md) |
| Intermediario de mensajes | Secundario | Transporta los eventos que publica el servicio y las órdenes que recibe (RabbitMQ, intercambio de tipo topic `EVENT_EXCHANGE`). | UC-001 a UC-003, UC-006 a UC-011 |
