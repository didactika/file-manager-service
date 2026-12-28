---
id: REQ
status: draft
origin: requirements
sourceOfTruth: model
---

# Requirements

## Index

- [Actors](./actors.md)
- [Requirements catalogue](./requirements.md)

## Use cases

<!-- use-cases:start -->

21 use cases, 5 actors.

| ID | Use case | Actor | Package | Requirement | Analysis | Design | Implementation | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| UC-001 | [Register and maintain a library](./use-cases/registerLibrary/README.md) | [Operator](./context-operator.svg) | Libraries | RF-001, RF-002 | [card](../analysis/use-cases/registerLibrary/README.md) | [card](../design/use-cases/registerLibrary/README.md) | [card](../implementation/use-cases/registerLibrary/README.md) | draft |
| UC-002 | [Upload a file](./use-cases/uploadFile/README.md) | [Application](./context-application.svg) | Files | RF-003, RF-004 | [card](../analysis/use-cases/uploadFile/README.md) | [card](../design/use-cases/uploadFile/README.md) | [card](../implementation/use-cases/uploadFile/README.md) | draft |
| UC-003 | [Find files](./use-cases/openFiles/README.md) | [Application](./context-application.svg) | Files | RF-005 | [card](../analysis/use-cases/openFiles/README.md) | [card](../design/use-cases/openFiles/README.md) | [card](../implementation/use-cases/openFiles/README.md) | draft |
| UC-004 | [Share a file with a read grant](./use-cases/shareFile/README.md) | [Application](./context-application.svg) | Sharing | RF-007 | [card](../analysis/use-cases/shareFile/README.md) | [card](../design/use-cases/shareFile/README.md) | [card](../implementation/use-cases/shareFile/README.md) | draft |
| UC-005 | [Read a file with a grant](./use-cases/readSharedFile/README.md) | [Other system](./context-other-system.svg) | Sharing | RF-008 | [card](../analysis/use-cases/readSharedFile/README.md) | [card](../design/use-cases/readSharedFile/README.md) | [card](../implementation/use-cases/readSharedFile/README.md) | draft |
| UC-006 | [Keep attachments of a file](./use-cases/keepAttachments/README.md) | [Application](./context-application.svg) | Attachments | RF-009 | [card](../analysis/use-cases/keepAttachments/README.md) | [card](../design/use-cases/keepAttachments/README.md) | [card](../implementation/use-cases/keepAttachments/README.md) | draft |
| UC-007 | [Synchronise a library](./use-cases/synchroniseLibrary/README.md) | [Operator](./context-operator.svg) | Libraries | RF-010 | [card](../analysis/use-cases/synchroniseLibrary/README.md) | [card](../design/use-cases/synchroniseLibrary/README.md) | [card](../implementation/use-cases/synchroniseLibrary/README.md) | draft |
| UC-008 | [Receive a provider notice](./use-cases/receiveProviderNotice/README.md) | [Storage provider](./context-storage-provider.svg) | Files | RF-011 | [card](../analysis/use-cases/receiveProviderNotice/README.md) | [card](../design/use-cases/receiveProviderNotice/README.md) | [card](../implementation/use-cases/receiveProviderNotice/README.md) | draft |
| UC-009 | [Operate the service](./use-cases/operateService/README.md) | [Operator](./context-operator.svg) | Operations | RF-012 | [card](../analysis/use-cases/operateService/README.md) | [card](../design/use-cases/operateService/README.md) | [card](../implementation/use-cases/operateService/README.md) | draft |
| UC-010 | [Order a read grant through the bus](./use-cases/orderReadGrant/README.md) | [Ordering service](./context-ordering-service.svg) | Orders | RF-013 | [card](../analysis/use-cases/orderReadGrant/README.md) | [card](../design/use-cases/orderReadGrant/README.md) | [card](../implementation/use-cases/orderReadGrant/README.md) | draft |
| UC-011 | [Order an attachment through the bus](./use-cases/orderAttachment/README.md) | [Ordering service](./context-ordering-service.svg) | Orders | RF-014 | [card](../analysis/use-cases/orderAttachment/README.md) | [card](../design/use-cases/orderAttachment/README.md) | [card](../implementation/use-cases/orderAttachment/README.md) | draft |
| UC-012 | [Read a file](./use-cases/openFile/README.md) | [Application](./context-application.svg) | Files | RF-005 | [card](../analysis/use-cases/openFile/README.md) | [card](../design/use-cases/openFile/README.md) | [card](../implementation/use-cases/openFile/README.md) | draft |
| UC-013 | [Change a file](./use-cases/editFile/README.md) | [Application](./context-application.svg) | Files | RF-005, RF-015 | [card](../analysis/use-cases/editFile/README.md) | [card](../design/use-cases/editFile/README.md) | [card](../implementation/use-cases/editFile/README.md) | draft |
| UC-014 | [Refresh a file from its provider](./use-cases/refreshFile/README.md) | [Application](./context-application.svg) | Files | RF-005 | [card](../analysis/use-cases/refreshFile/README.md) | [card](../design/use-cases/refreshFile/README.md) | [card](../implementation/use-cases/refreshFile/README.md) | draft |
| UC-015 | [Delete files](./use-cases/deleteFile/README.md) | [Application](./context-application.svg) | Files | RF-005, RF-015 | [card](../analysis/use-cases/deleteFile/README.md) | [card](../design/use-cases/deleteFile/README.md) | [card](../implementation/use-cases/deleteFile/README.md) | draft |
| UC-016 | [List the folders](./use-cases/openFolders/README.md) | [Application](./context-application.svg) | Files | RF-006 | [card](../analysis/use-cases/openFolders/README.md) | [card](../design/use-cases/openFolders/README.md) | [card](../implementation/use-cases/openFolders/README.md) | draft |
| UC-017 | [Create a folder](./use-cases/createFolder/README.md) | [Application](./context-application.svg) | Files | RF-006 | [card](../analysis/use-cases/createFolder/README.md) | [card](../design/use-cases/createFolder/README.md) | [card](../implementation/use-cases/createFolder/README.md) | draft |
| UC-018 | [Delete a folder](./use-cases/deleteFolder/README.md) | [Application](./context-application.svg) | Files | RF-006 | [card](../analysis/use-cases/deleteFolder/README.md) | [card](../design/use-cases/deleteFolder/README.md) | [card](../implementation/use-cases/deleteFolder/README.md) | draft |
| UC-019 | [Order the content of an attachment through the bus](./use-cases/orderAttachmentContent/README.md) | [Ordering service](./context-ordering-service.svg) | Orders | RF-016 | [card](../analysis/use-cases/orderAttachmentContent/README.md) | [card](../design/use-cases/orderAttachmentContent/README.md) | [card](../implementation/use-cases/orderAttachmentContent/README.md) | draft |
| UC-020 | [Order the revocation of read grants through the bus](./use-cases/orderGrantRevocation/README.md) | [Ordering service](./context-ordering-service.svg) | Orders | RF-017 | [card](../analysis/use-cases/orderGrantRevocation/README.md) | [card](../design/use-cases/orderGrantRevocation/README.md) | [card](../implementation/use-cases/orderGrantRevocation/README.md) | draft |
| UC-021 | [Create keys](./use-cases/createKeys/README.md) | [Operator](./context-operator.svg) | Operations | RF-018 | [card](../analysis/use-cases/createKeys/README.md) | [card](../design/use-cases/createKeys/README.md) | [card](../implementation/use-cases/createKeys/README.md) | draft |

### Use-case diagram

![Use cases](./use-case-overview.svg)

### By actor

#### Application

![Application](./use-cases-application.svg)

#### Operator

![Operator](./use-cases-operator.svg)

#### Ordering service

![Ordering service](./use-cases-orderingservice.svg)

#### Other system

![Other system](./use-cases-othersystem.svg)

#### Storage provider

![Storage provider](./use-cases-storageprovider.svg)

### By package

#### Libraries

![Libraries](./use-cases-package_libraries.svg)

#### Files

![Files](./use-cases-package_files.svg)

#### Sharing

![Sharing](./use-cases-package_sharing.svg)

#### Attachments

![Attachments](./use-cases-package_attachments.svg)

#### Operations

![Operations](./use-cases-package_operations.svg)

#### Orders

![Orders](./use-cases-package_orders.svg)

<!-- use-cases:end -->

The index and its diagrams are generated from the use-case cards by the `index` command. Edit the cards (front matter: `actor`, `package`, `includes`, `extends`), not this block.

## Conventions

- `specification.puml` is the behavioural source of truth of a use case: a statechart with the Actor/System conversation.
- The interface of the service is its HTTP API and the message bus, so use cases have no wireframes.
- Each use-case folder holds `README.md` and `specification.puml`.
