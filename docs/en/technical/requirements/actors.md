---
id: ACT
status: draft
origin: code
sourceOfTruth: code
---

# Actors

| Actor | Type | Goal | Related use cases |
| --- | --- | --- | --- |
| Operator | Primary | Run the service: register libraries and their credentials, ask for synchronisations, watch health, queue and figures. Calls with a service key or token that holds `libraries:admin` or `operations:read`. | [UC-001](./use-cases/registerLibrary/README.md), [UC-007](./use-cases/synchroniseLibrary/README.md), [UC-009](./use-cases/operateService/README.md), [UC-021](./use-cases/createKeys/README.md) |
| Application | Primary | Store and manage files: create them, read, change and delete them, keep their attachments and share them with read grants. Calls with a service key or token that holds `files:read`, `files:write`, `files:delete`, `attachments:write` or `grants:create`, limited to some libraries or to all. | [UC-002](./use-cases/uploadFile/README.md), [UC-003](./use-cases/openFiles/README.md), [UC-004](./use-cases/shareFile/README.md), [UC-006](./use-cases/keepAttachments/README.md), [UC-012](./use-cases/openFile/README.md), [UC-013](./use-cases/editFile/README.md), [UC-014](./use-cases/refreshFile/README.md), [UC-015](./use-cases/deleteFile/README.md), [UC-016](./use-cases/openFolders/README.md), [UC-017](./use-cases/createFolder/README.md), [UC-018](./use-cases/deleteFolder/README.md) |
| Other system | Primary | Read a file with the address of a read grant, with no other credential. | [UC-005](./use-cases/readSharedFile/README.md) |
| Storage provider | Primary | Tell the service, with a signed notice, that a file changed. As a secondary actor, it keeps the content and answers every call of the modules. | [UC-008](./use-cases/receiveProviderNotice/README.md) |
| Ordering service | Primary | Ask through the message bus for a read grant or its revocation, or for an attachment to be stored or read, and receive one answer per order. | [UC-010](./use-cases/orderReadGrant/README.md), [UC-011](./use-cases/orderAttachment/README.md), [UC-019](./use-cases/orderAttachmentContent/README.md), [UC-020](./use-cases/orderGrantRevocation/README.md) |
| Message broker | Secondary | Carries the events the service publishes and the orders it takes (RabbitMQ, topic exchange `EVENT_EXCHANGE`). | UC-001 to UC-004 and UC-006 to UC-020 |
