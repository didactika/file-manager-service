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

<!-- rup-flow:use-cases:start -->

| ID | Use case | Actor | Package | Requirement | Analysis | Design | Implementation | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| UC-001 | [Registrar y mantener una biblioteca](./use-cases/registerLibrary/README.md) | Operator | Libraries | RF-001, RF-002 | [card](../analysis/use-cases/registerLibrary/README.md) | [card](../design/use-cases/registerLibrary/README.md) | [card](../implementation/use-cases/registerLibrary/README.md) | draft |
| UC-002 | [Subir un archivo](./use-cases/uploadFile/README.md) | Application | Files | RF-003, RF-004 | [card](../analysis/use-cases/uploadFile/README.md) | [card](../design/use-cases/uploadFile/README.md) | [card](../implementation/use-cases/uploadFile/README.md) | draft |
| UC-003 | [Buscar, cambiar y borrar archivos](./use-cases/manageFiles/README.md) | Application | Files | RF-005, RF-006 | [card](../analysis/use-cases/manageFiles/README.md) | [card](../design/use-cases/manageFiles/README.md) | [card](../implementation/use-cases/manageFiles/README.md) | draft |
| UC-004 | [Compartir un archivo con un permiso de lectura](./use-cases/shareFile/README.md) | Application | Sharing | RF-007 | [card](../analysis/use-cases/shareFile/README.md) | [card](../design/use-cases/shareFile/README.md) | [card](../implementation/use-cases/shareFile/README.md) | draft |
| UC-005 | [Leer un archivo con un permiso](./use-cases/readSharedFile/README.md) | Other system | Sharing | RF-008 | [card](../analysis/use-cases/readSharedFile/README.md) | [card](../design/use-cases/readSharedFile/README.md) | [card](../implementation/use-cases/readSharedFile/README.md) | draft |
| UC-006 | [Guardar los adjuntos de un archivo](./use-cases/keepAttachments/README.md) | Application | Attachments | RF-009 | [card](../analysis/use-cases/keepAttachments/README.md) | [card](../design/use-cases/keepAttachments/README.md) | [card](../implementation/use-cases/keepAttachments/README.md) | draft |
| UC-007 | [Sincronizar una biblioteca](./use-cases/synchroniseLibrary/README.md) | Operator | Libraries | RF-010 | [card](../analysis/use-cases/synchroniseLibrary/README.md) | [card](../design/use-cases/synchroniseLibrary/README.md) | [card](../implementation/use-cases/synchroniseLibrary/README.md) | draft |
| UC-008 | [Recibir un aviso del proveedor](./use-cases/receiveProviderNotice/README.md) | Storage provider | Files | RF-011 | [card](../analysis/use-cases/receiveProviderNotice/README.md) | [card](../design/use-cases/receiveProviderNotice/README.md) | [card](../implementation/use-cases/receiveProviderNotice/README.md) | draft |
| UC-009 | [Operar el servicio](./use-cases/operateService/README.md) | Operator | Operations | RF-012 | [card](../analysis/use-cases/operateService/README.md) | [card](../design/use-cases/operateService/README.md) | [card](../implementation/use-cases/operateService/README.md) | draft |
| UC-010 | [Pedir un permiso de lectura por el bus](./use-cases/orderReadGrant/README.md) | Ordering service | Orders | RF-013 | [card](../analysis/use-cases/orderReadGrant/README.md) | [card](../design/use-cases/orderReadGrant/README.md) | [card](../implementation/use-cases/orderReadGrant/README.md) | draft |
| UC-011 | [Pedir un adjunto por el bus](./use-cases/orderAttachment/README.md) | Ordering service | Orders | RF-014 | [card](../analysis/use-cases/orderAttachment/README.md) | [card](../design/use-cases/orderAttachment/README.md) | [card](../implementation/use-cases/orderAttachment/README.md) | draft |

### Use-case diagram

![Use cases](./use-case-overview.svg)

### By actor

#### Application

![Application](./use-cases-application.svg)

#### Operator

![Operator](./use-cases-operator.svg)

#### Ordering service

![Ordering service](./use-cases-ordering_service.svg)

#### Other system

![Other system](./use-cases-other_system.svg)

#### Storage provider

![Storage provider](./use-cases-storage_provider.svg)

<!-- rup-flow:use-cases:end -->

El índice y sus diagramas los genera el comando `index` a partir de las tarjetas de los casos de uso. Edite las tarjetas (cabecera: `actor`, `package`, `includes`, `extends`), no este bloque.

## Convenciones

- `specification.puml` es la fuente de verdad del comportamiento de un caso de uso: un diagrama de estados con la conversación Actor/Sistema.
- La interfaz del servicio es su API HTTP y el bus de mensajes, por lo que los casos de uso no tienen prototipos de pantalla.
- Cada carpeta de caso de uso tiene `README.md` y `specification.puml`.
