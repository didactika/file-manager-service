---
id: ANA
status: draft
origin: code
sourceOfTruth: code
---

# Analysis

## Analysis classes

![Analysis classes](./class-diagram.svg)

### Files and folders

![Analysis classes: files and folders](./class-diagram-files.svg)

### Sharing and attachments

![Analysis classes: sharing and attachments](./class-diagram-sharing.svg)

### Libraries and operations

![Analysis classes: libraries and operations](./class-diagram-libraries.svg)

### Orders

![Analysis classes: orders](./class-diagram-orders.svg)

Stereotypes: `<<boundary>>` interface, `<<control>>` coordination, `<<entity>>` domain information.

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| FilesApi, FoldersApi | boundary | The routes of files, batches, tasks and folders. |
| GrantsApi, AttachmentsApi | boundary | The routes of read grants and attachments. |
| LibrariesApi, OperationsApi | boundary | The routes of libraries, the queue, the metrics and the health. |
| ContentApi, UploadsApi, WebhooksApi | boundary | The routes that need no key: the address of a grant, an upload through the service and the notices of the providers. |
| OrderConsumer | boundary | Takes the orders from the message bus, checks them and turns each into one job. |
| CreateKeysCommand | boundary | Reads the arguments of the keys command and prints. |
| AccessGuard | control | Checks the key or token, the scope of the route and the libraries the identity may see, and records every refusal. |
| LibraryController | control | Registers libraries, checks their settings and credentials, and synchronises them. |
| FileController, FolderController | control | Create, list, change and delete files and folders, and turn large batches into tasks. |
| FileStateController | control | Applies what a provider says to a file and publishes only what changed. |
| ReadGrantController | control | Issues, counts and revokes read grants. |
| AttachmentController | control | Writes attachments under their conditions and saves their sheets. |
| OrderController | control | Runs an order once and writes its one answer. |
| JobController | control | Claims jobs from the queue, runs them, retries them and records failures. |
| ProviderGateway | control | Speaks to the provider of a library through its module, with limits, retries and a log of every call. |
| EventOutbox | control | Writes each event in the transaction of its change; a separate process publishes it. |
| CreateKeysController | control | Creates secrets and key pairs. |
| Library, LibraryCredential, ProviderModule, File, Folder, Upload, Attachment, ReadGrant, Task, Job, Order, Event, DeletionMark, AuditEntry | entity | The stored information. |

## Use-case realizations

| ID | Use case | Collaboration |
| --- | --- | --- |
| UC-001 | [Register and maintain a library](./use-cases/registerLibrary/README.md) | [collaboration](./use-cases/registerLibrary/collaboration.svg) |
| UC-002 | [Upload a file](./use-cases/uploadFile/README.md) | [collaboration](./use-cases/uploadFile/collaboration.svg) |
| UC-003 | [Find files](./use-cases/openFiles/README.md) | [collaboration](./use-cases/openFiles/collaboration.svg) |
| UC-004 | [Share a file with a read grant](./use-cases/shareFile/README.md) | [collaboration](./use-cases/shareFile/collaboration.svg) |
| UC-005 | [Read a file with a grant](./use-cases/readSharedFile/README.md) | [collaboration](./use-cases/readSharedFile/collaboration.svg) |
| UC-006 | [Keep attachments of a file](./use-cases/keepAttachments/README.md) | [collaboration](./use-cases/keepAttachments/collaboration.svg) |
| UC-007 | [Synchronise a library](./use-cases/synchroniseLibrary/README.md) | [collaboration](./use-cases/synchroniseLibrary/collaboration.svg) |
| UC-008 | [Receive a provider notice](./use-cases/receiveProviderNotice/README.md) | [collaboration](./use-cases/receiveProviderNotice/collaboration.svg) |
| UC-009 | [Operate the service](./use-cases/operateService/README.md) | [collaboration](./use-cases/operateService/collaboration.svg) |
| UC-010 | [Order a read grant through the bus](./use-cases/orderReadGrant/README.md) | [collaboration](./use-cases/orderReadGrant/collaboration.svg) |
| UC-011 | [Order an attachment through the bus](./use-cases/orderAttachment/README.md) | [collaboration](./use-cases/orderAttachment/collaboration.svg) |
| UC-012 | [Read a file](./use-cases/openFile/README.md) | [collaboration](./use-cases/openFile/collaboration.svg) |
| UC-013 | [Change a file](./use-cases/editFile/README.md) | [collaboration](./use-cases/editFile/collaboration.svg) |
| UC-014 | [Refresh a file from its provider](./use-cases/refreshFile/README.md) | [collaboration](./use-cases/refreshFile/collaboration.svg) |
| UC-015 | [Delete files](./use-cases/deleteFile/README.md) | [collaboration](./use-cases/deleteFile/collaboration.svg) |
| UC-016 | [List the folders](./use-cases/openFolders/README.md) | [collaboration](./use-cases/openFolders/collaboration.svg) |
| UC-017 | [Create a folder](./use-cases/createFolder/README.md) | [collaboration](./use-cases/createFolder/collaboration.svg) |
| UC-018 | [Delete a folder](./use-cases/deleteFolder/README.md) | [collaboration](./use-cases/deleteFolder/collaboration.svg) |
| UC-019 | [Order the content of an attachment through the bus](./use-cases/orderAttachmentContent/README.md) | [collaboration](./use-cases/orderAttachmentContent/collaboration.svg) |
| UC-020 | [Order the revocation of read grants through the bus](./use-cases/orderGrantRevocation/README.md) | [collaboration](./use-cases/orderGrantRevocation/collaboration.svg) |
| UC-021 | [Create keys](./use-cases/createKeys/README.md) | [collaboration](./use-cases/createKeys/collaboration.svg) |
