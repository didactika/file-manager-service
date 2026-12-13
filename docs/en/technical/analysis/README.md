---
id: ANA
status: draft
origin: code
sourceOfTruth: code
---

# Analysis

## Analysis classes

![Analysis classes](./class-diagram.svg)

Stereotypes: `<<boundary>>` interface, `<<control>>` coordination, `<<entity>>` domain information.

| Class | Stereotype | Responsibility |
| --- | --- | --- |
| HTTP API | boundary | The routes that applications and operators call with a key or a token. |
| Public addresses | boundary | The routes that need no key: the address of a grant, an upload through the service and the notices of the providers. |
| Order intake | boundary | Takes the orders from the message bus, checks them and turns each into one job. |
| Access guard | control | Checks the key or token, the scope of the route and the libraries the identity may see, and records every refusal. |
| Library manager | control | Registers libraries, checks their settings and credentials, and starts synchronisations. |
| File manager | control | Creates, lists, changes and deletes files, and turns large batches into tasks. |
| File state keeper | control | Applies what a provider says to a file and publishes only what changed. |
| Grant manager | control | Issues, counts and revokes read grants. |
| Attachment manager | control | Writes attachments under their conditions and saves their sheets. |
| Synchroniser | control | Reads a library page by page and brings its records in line. |
| Order runner | control | Runs an order once and writes its one answer. |
| Worker | control | Claims jobs from the queue, runs them, retries them and records failures. |
| Provider gateway | control | Speaks to the provider of a library through its module, with limits, retries and a log of every call. |
| Event outbox | control | Writes each event in the transaction of its change; a separate process publishes it. |
| Library, File, Attachment, Read grant, Task, Job, Order, Event | entity | The stored information. |

## Use-case realizations

| ID | Use case | Collaboration |
| --- | --- | --- |
| UC-001 | [Register and maintain a library](./use-cases/registerLibrary/README.md) | [collaboration](./use-cases/registerLibrary/collaboration.svg) |
| UC-002 | [Upload a file](./use-cases/uploadFile/README.md) | [collaboration](./use-cases/uploadFile/collaboration.svg) |
| UC-003 | [Find, change and delete files](./use-cases/manageFiles/README.md) | [collaboration](./use-cases/manageFiles/collaboration.svg) |
| UC-004 | [Share a file with a read grant](./use-cases/shareFile/README.md) | [collaboration](./use-cases/shareFile/collaboration.svg) |
| UC-005 | [Read a file with a grant](./use-cases/readSharedFile/README.md) | [collaboration](./use-cases/readSharedFile/collaboration.svg) |
| UC-006 | [Keep attachments of a file](./use-cases/keepAttachments/README.md) | [collaboration](./use-cases/keepAttachments/collaboration.svg) |
| UC-007 | [Synchronise a library](./use-cases/synchroniseLibrary/README.md) | [collaboration](./use-cases/synchroniseLibrary/collaboration.svg) |
| UC-008 | [Receive a provider notice](./use-cases/receiveProviderNotice/README.md) | [collaboration](./use-cases/receiveProviderNotice/collaboration.svg) |
| UC-009 | [Operate the service](./use-cases/operateService/README.md) | [collaboration](./use-cases/operateService/collaboration.svg) |
| UC-010 | [Order a read grant through the bus](./use-cases/orderReadGrant/README.md) | [collaboration](./use-cases/orderReadGrant/collaboration.svg) |
| UC-011 | [Order an attachment through the bus](./use-cases/orderAttachment/README.md) | [collaboration](./use-cases/orderAttachment/collaboration.svg) |
