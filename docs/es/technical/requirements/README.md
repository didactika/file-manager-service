---
id: REQ
status: draft
origin: requirements
sourceOfTruth: model
---

# Requisitos

## Índice

- [Actores](./actors.md)
- [Catálogo de requisitos](./requirements.md)

## Casos de uso

<!-- use-cases:start -->

21 casos de uso, 5 actores.

| ID | Caso de uso | Actor | Paquete | Requisito | Análisis | Diseño | Implementación | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| UC-001 | [Registrar y mantener una biblioteca](./use-cases/registerLibrary/README.md) | [Operador](./context-operator.svg) | Bibliotecas | RF-001, RF-002 | [ficha](../analysis/use-cases/registerLibrary/README.md) | [ficha](../design/use-cases/registerLibrary/README.md) | [ficha](../implementation/use-cases/registerLibrary/README.md) | borrador |
| UC-002 | [Subir un archivo](./use-cases/uploadFile/README.md) | [Aplicación](./context-application.svg) | Archivos | RF-003, RF-004 | [ficha](../analysis/use-cases/uploadFile/README.md) | [ficha](../design/use-cases/uploadFile/README.md) | [ficha](../implementation/use-cases/uploadFile/README.md) | borrador |
| UC-003 | [Buscar archivos](./use-cases/openFiles/README.md) | [Aplicación](./context-application.svg) | Archivos | RF-005 | [ficha](../analysis/use-cases/openFiles/README.md) | [ficha](../design/use-cases/openFiles/README.md) | [ficha](../implementation/use-cases/openFiles/README.md) | borrador |
| UC-004 | [Compartir un archivo con un permiso de lectura](./use-cases/shareFile/README.md) | [Aplicación](./context-application.svg) | Compartición | RF-007 | [ficha](../analysis/use-cases/shareFile/README.md) | [ficha](../design/use-cases/shareFile/README.md) | [ficha](../implementation/use-cases/shareFile/README.md) | borrador |
| UC-005 | [Leer un archivo con un permiso](./use-cases/readSharedFile/README.md) | [Otro sistema](./context-other-system.svg) | Compartición | RF-008 | [ficha](../analysis/use-cases/readSharedFile/README.md) | [ficha](../design/use-cases/readSharedFile/README.md) | [ficha](../implementation/use-cases/readSharedFile/README.md) | borrador |
| UC-006 | [Guardar los adjuntos de un archivo](./use-cases/keepAttachments/README.md) | [Aplicación](./context-application.svg) | Adjuntos | RF-009 | [ficha](../analysis/use-cases/keepAttachments/README.md) | [ficha](../design/use-cases/keepAttachments/README.md) | [ficha](../implementation/use-cases/keepAttachments/README.md) | borrador |
| UC-007 | [Sincronizar una biblioteca](./use-cases/synchroniseLibrary/README.md) | [Operador](./context-operator.svg) | Bibliotecas | RF-010 | [ficha](../analysis/use-cases/synchroniseLibrary/README.md) | [ficha](../design/use-cases/synchroniseLibrary/README.md) | [ficha](../implementation/use-cases/synchroniseLibrary/README.md) | borrador |
| UC-008 | [Recibir un aviso del proveedor](./use-cases/receiveProviderNotice/README.md) | [Proveedor de almacenamiento](./context-storage-provider.svg) | Archivos | RF-011 | [ficha](../analysis/use-cases/receiveProviderNotice/README.md) | [ficha](../design/use-cases/receiveProviderNotice/README.md) | [ficha](../implementation/use-cases/receiveProviderNotice/README.md) | borrador |
| UC-009 | [Operar el servicio](./use-cases/operateService/README.md) | [Operador](./context-operator.svg) | Operaciones | RF-012 | [ficha](../analysis/use-cases/operateService/README.md) | [ficha](../design/use-cases/operateService/README.md) | [ficha](../implementation/use-cases/operateService/README.md) | borrador |
| UC-010 | [Pedir un permiso de lectura por el bus](./use-cases/orderReadGrant/README.md) | [Servicio que ordena](./context-ordering-service.svg) | Órdenes | RF-013 | [ficha](../analysis/use-cases/orderReadGrant/README.md) | [ficha](../design/use-cases/orderReadGrant/README.md) | [ficha](../implementation/use-cases/orderReadGrant/README.md) | borrador |
| UC-011 | [Pedir un adjunto por el bus](./use-cases/orderAttachment/README.md) | [Servicio que ordena](./context-ordering-service.svg) | Órdenes | RF-014 | [ficha](../analysis/use-cases/orderAttachment/README.md) | [ficha](../design/use-cases/orderAttachment/README.md) | [ficha](../implementation/use-cases/orderAttachment/README.md) | borrador |
| UC-012 | [Leer un archivo](./use-cases/openFile/README.md) | [Aplicación](./context-application.svg) | Archivos | RF-005 | [ficha](../analysis/use-cases/openFile/README.md) | [ficha](../design/use-cases/openFile/README.md) | [ficha](../implementation/use-cases/openFile/README.md) | borrador |
| UC-013 | [Cambiar un archivo](./use-cases/editFile/README.md) | [Aplicación](./context-application.svg) | Archivos | RF-005, RF-015 | [ficha](../analysis/use-cases/editFile/README.md) | [ficha](../design/use-cases/editFile/README.md) | [ficha](../implementation/use-cases/editFile/README.md) | borrador |
| UC-014 | [Actualizar un archivo desde su proveedor](./use-cases/refreshFile/README.md) | [Aplicación](./context-application.svg) | Archivos | RF-005 | [ficha](../analysis/use-cases/refreshFile/README.md) | [ficha](../design/use-cases/refreshFile/README.md) | [ficha](../implementation/use-cases/refreshFile/README.md) | borrador |
| UC-015 | [Borrar archivos](./use-cases/deleteFile/README.md) | [Aplicación](./context-application.svg) | Archivos | RF-005, RF-015 | [ficha](../analysis/use-cases/deleteFile/README.md) | [ficha](../design/use-cases/deleteFile/README.md) | [ficha](../implementation/use-cases/deleteFile/README.md) | borrador |
| UC-016 | [Listar las carpetas](./use-cases/openFolders/README.md) | [Aplicación](./context-application.svg) | Archivos | RF-006 | [ficha](../analysis/use-cases/openFolders/README.md) | [ficha](../design/use-cases/openFolders/README.md) | [ficha](../implementation/use-cases/openFolders/README.md) | borrador |
| UC-017 | [Crear una carpeta](./use-cases/createFolder/README.md) | [Aplicación](./context-application.svg) | Archivos | RF-006 | [ficha](../analysis/use-cases/createFolder/README.md) | [ficha](../design/use-cases/createFolder/README.md) | [ficha](../implementation/use-cases/createFolder/README.md) | borrador |
| UC-018 | [Borrar una carpeta](./use-cases/deleteFolder/README.md) | [Aplicación](./context-application.svg) | Archivos | RF-006 | [ficha](../analysis/use-cases/deleteFolder/README.md) | [ficha](../design/use-cases/deleteFolder/README.md) | [ficha](../implementation/use-cases/deleteFolder/README.md) | borrador |
| UC-019 | [Pedir por el bus el contenido de un adjunto](./use-cases/orderAttachmentContent/README.md) | [Servicio que ordena](./context-ordering-service.svg) | Órdenes | RF-016 | [ficha](../analysis/use-cases/orderAttachmentContent/README.md) | [ficha](../design/use-cases/orderAttachmentContent/README.md) | [ficha](../implementation/use-cases/orderAttachmentContent/README.md) | borrador |
| UC-020 | [Pedir por el bus la revocación de permisos de lectura](./use-cases/orderGrantRevocation/README.md) | [Servicio que ordena](./context-ordering-service.svg) | Órdenes | RF-017 | [ficha](../analysis/use-cases/orderGrantRevocation/README.md) | [ficha](../design/use-cases/orderGrantRevocation/README.md) | [ficha](../implementation/use-cases/orderGrantRevocation/README.md) | borrador |
| UC-021 | [Crear claves](./use-cases/createKeys/README.md) | [Operador](./context-operator.svg) | Operaciones | RF-018 | [ficha](../analysis/use-cases/createKeys/README.md) | [ficha](../design/use-cases/createKeys/README.md) | [ficha](../implementation/use-cases/createKeys/README.md) | borrador |

### Diagrama de casos de uso

![Casos de uso](./use-case-overview.svg)

### Por actor

#### Aplicación

![Aplicación](./use-cases-application.svg)

#### Operador

![Operador](./use-cases-operator.svg)

#### Servicio que ordena

![Servicio que ordena](./use-cases-orderingservice.svg)

#### Otro sistema

![Otro sistema](./use-cases-othersystem.svg)

#### Proveedor de almacenamiento

![Proveedor de almacenamiento](./use-cases-storageprovider.svg)

### Por paquete

#### Bibliotecas

![Bibliotecas](./use-cases-package_libraries.svg)

#### Archivos

![Archivos](./use-cases-package_files.svg)

#### Compartición

![Compartición](./use-cases-package_sharing.svg)

#### Adjuntos

![Adjuntos](./use-cases-package_attachments.svg)

#### Operaciones

![Operaciones](./use-cases-package_operations.svg)

#### Órdenes

![Órdenes](./use-cases-package_orders.svg)

<!-- use-cases:end -->

El índice y sus diagramas los genera el comando `index` a partir de las tarjetas de los casos de uso. Edite las tarjetas (cabecera: `actor`, `package`, `includes`, `extends`), no este bloque.

## Convenciones

- `specification.puml` es la fuente de verdad del comportamiento de un caso de uso: un diagrama de estados con la conversación Actor/Sistema.
- La interfaz del servicio es su API HTTP y el bus de mensajes, por lo que los casos de uso no tienen prototipos de pantalla.
- Cada carpeta de caso de uso tiene `README.md` y `specification.puml`.
