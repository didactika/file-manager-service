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

<!-- rup-flow:use-cases:start -->

| ID | Use case | Actor | Package | Requirement | Analysis | Design | Implementation | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| UC-001 | [Register and maintain a library](./use-cases/registerLibrary/README.md) | Operator | Libraries | RF-001, RF-002 | [card](../analysis/use-cases/registerLibrary/README.md) | [card](../design/use-cases/registerLibrary/README.md) | [card](../implementation/use-cases/registerLibrary/README.md) | draft |
| UC-002 | [Upload a file](./use-cases/uploadFile/README.md) | Application | Files | RF-003, RF-004 | [card](../analysis/use-cases/uploadFile/README.md) | [card](../design/use-cases/uploadFile/README.md) | [card](../implementation/use-cases/uploadFile/README.md) | draft |
| UC-003 | [Find, change and delete files](./use-cases/manageFiles/README.md) | Application | Files | RF-005, RF-006 | [card](../analysis/use-cases/manageFiles/README.md) | [card](../design/use-cases/manageFiles/README.md) | [card](../implementation/use-cases/manageFiles/README.md) | draft |
| UC-004 | [Share a file with a read grant](./use-cases/shareFile/README.md) | Application | Sharing | RF-007 | [card](../analysis/use-cases/shareFile/README.md) | [card](../design/use-cases/shareFile/README.md) | [card](../implementation/use-cases/shareFile/README.md) | draft |
| UC-005 | [Read a file with a grant](./use-cases/readSharedFile/README.md) | Other system | Sharing | RF-008 | [card](../analysis/use-cases/readSharedFile/README.md) | [card](../design/use-cases/readSharedFile/README.md) | [card](../implementation/use-cases/readSharedFile/README.md) | draft |
| UC-006 | [Keep attachments of a file](./use-cases/keepAttachments/README.md) | Application | Attachments | RF-009 | [card](../analysis/use-cases/keepAttachments/README.md) | [card](../design/use-cases/keepAttachments/README.md) | [card](../implementation/use-cases/keepAttachments/README.md) | draft |
| UC-007 | [Synchronise a library](./use-cases/synchroniseLibrary/README.md) | Operator | Libraries | RF-010 | [card](../analysis/use-cases/synchroniseLibrary/README.md) | [card](../design/use-cases/synchroniseLibrary/README.md) | [card](../implementation/use-cases/synchroniseLibrary/README.md) | draft |
| UC-008 | [Receive a provider notice](./use-cases/receiveProviderNotice/README.md) | Storage provider | Files | RF-011 | [card](../analysis/use-cases/receiveProviderNotice/README.md) | [card](../design/use-cases/receiveProviderNotice/README.md) | [card](../implementation/use-cases/receiveProviderNotice/README.md) | draft |
| UC-009 | [Operate the service](./use-cases/operateService/README.md) | Operator | Operations | RF-012 | [card](../analysis/use-cases/operateService/README.md) | [card](../design/use-cases/operateService/README.md) | [card](../implementation/use-cases/operateService/README.md) | draft |
| UC-010 | [Order a read grant through the bus](./use-cases/orderReadGrant/README.md) | Ordering service | Orders | RF-013 | [card](../analysis/use-cases/orderReadGrant/README.md) | [card](../design/use-cases/orderReadGrant/README.md) | [card](../implementation/use-cases/orderReadGrant/README.md) | draft |
| UC-011 | [Order an attachment through the bus](./use-cases/orderAttachment/README.md) | Ordering service | Orders | RF-014 | [card](../analysis/use-cases/orderAttachment/README.md) | [card](../design/use-cases/orderAttachment/README.md) | [card](../implementation/use-cases/orderAttachment/README.md) | draft |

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

The index and its diagrams are generated from the use-case cards by the `index` command. Edit the cards (front matter: `actor`, `package`, `includes`, `extends`), not this block.

## Conventions

- `specification.puml` is the behavioural source of truth of a use case: a statechart with the Actor/System conversation.
- The interface of the service is its HTTP API and the message bus, so use cases have no wireframes.
- Each use-case folder holds `README.md` and `specification.puml`.
