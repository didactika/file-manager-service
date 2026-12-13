---
id: IMP
status: draft
origin: code
sourceOfTruth: code
---

# Implementation

This folder links the model to the code. The [code map](./code-map.md) lists each model element and where it lives; each use case has a card with its code and its tests.

The tests live in `tests/`: `unit` for rules that need nothing else, `integration` for the processes against a real database and broker, `providers` for each provider module against an emulator, and `contract` for the HTTP API and the messages against `docs/api/openapi.yaml` and `docs/api/asyncapi.yaml`.

| ID | Use case | Card |
| --- | --- | --- |
| UC-001 | Register and maintain a library | [implementation](./use-cases/registerLibrary/README.md) |
| UC-002 | Upload a file | [implementation](./use-cases/uploadFile/README.md) |
| UC-003 | Find, change and delete files | [implementation](./use-cases/manageFiles/README.md) |
| UC-004 | Share a file with a read grant | [implementation](./use-cases/shareFile/README.md) |
| UC-005 | Read a file with a grant | [implementation](./use-cases/readSharedFile/README.md) |
| UC-006 | Keep attachments of a file | [implementation](./use-cases/keepAttachments/README.md) |
| UC-007 | Synchronise a library | [implementation](./use-cases/synchroniseLibrary/README.md) |
| UC-008 | Receive a provider notice | [implementation](./use-cases/receiveProviderNotice/README.md) |
| UC-009 | Operate the service | [implementation](./use-cases/operateService/README.md) |
| UC-010 | Order a read grant through the bus | [implementation](./use-cases/orderReadGrant/README.md) |
| UC-011 | Order an attachment through the bus | [implementation](./use-cases/orderAttachment/README.md) |
