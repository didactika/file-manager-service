---
title: Use cases
summary: Who uses the service and for what, as nine use cases, with the business rules that govern each one.
order: 20
---

# Use cases

This document lists who uses the service, the nine use cases and the rules that govern them. The rules are numbered `BR-1` to `BR-9`; [Traceability](../implementation/traceability.md) points each one to the code and the tests.

| Actor | Who |
|---|---|
| Application | A program with a service key or a token that stores and manages files |
| Operator | Whoever runs the service: registers libraries, sets credentials, watches the queue |
| Other system | Whoever holds a read grant and reads a file with it, without any other credential |
| Ordering service | A service that sends orders on the message bus and listens to the answers |
| Provider | The storage provider, when it sends signed notices |

![The actors of the service and the use cases each one takes part in](./use-cases.svg)

## Summary

| Id | Use case | Actor | Rules |
|---|---|---|---|
| UC-1 | Register a library and set its credentials | Operator | The provider module must be turned on; settings are checked by its module; credentials are checked against the provider before they are kept, and never returned |
| UC-2 | Upload a file | Application | The grant expires; the content goes straight to the provider when the module can sign; a file becomes available only when the provider has the content |
| UC-3 | Find, change and delete files | Application | Only libraries the identity may see; a change publishes only what changed; batches over 100 become a task |
| UC-4 | Share a file with a read grant | Application, other system | Only an available file; the token is kept as a fingerprint; expiry, uses and revocation are checked in one statement |
| UC-5 | Keep attachments | Application | Conditional writes; a batch reports each item; content at the provider, the service keeps the sheet |
| UC-6 | Synchronise a library | Operator | On demand only; adopts unknown files; publishes only real differences; never brings back a deleted file |
| UC-7 | Receive a provider notice | Provider | Signed; a hint only: the state is read from the provider before anything is published |
| UC-8 | Operate the service | Operator | Queue, metrics and health without content; failed jobs publish `notification_generated` |
| UC-9 | Ask for a read grant or an attachment through the bus | Ordering service | Each order is run and answered once; the address of a grant is sealed for its requester when its key is known; an attachment written by a person is replaced only when the order says so |

## UC-1 Register a library and its credentials

1. The operator lists the modules of the deployment with `GET /v1/providers`.
2. It registers the library with its provider, external id, name and settings. The settings are checked by the module; a library of the local module is checked at once.
3. It sets the credentials, as values or as references to mounted secrets. The service opens the library at the provider with them, and keeps them only if that works: values encrypted with the master key, references as names.
4. `library_registered` is published.

## UC-2 Upload a file

1. The application asks for a file with its name and media type.
2. The service reserves it at the provider, signs an upload grant (or gives an address of its own when the module cannot sign) and, in one transaction, writes the file as `pending`, queues its first check and writes `file_created`.
3. The application sends the content as the grant says, or the provider copies it from an address.
4. The service learns that the content arrived, from the end of an upload through it, a notice or its own check, reads the state from the provider, makes the file `available` and publishes `file_available`.

## UC-3 Find, change and delete files

The application lists, reads, changes and deletes files, one by one or up to 10,000 at a time. Batches of more than 100 become a task followed with `GET /v1/tasks/{uuid}`. A deletion removes the content at the provider too and leaves a mark.

## UC-4 Share a file with a read grant

The application creates a grant for a rendition of an available file, with an expiry and a number of uses, and gives its address to another system. Each use redirects to an address the provider signed for a few minutes, or streams the content when the module cannot sign. The grant can be revoked.

## UC-5 Keep attachments

The application stores captions, thumbnails and other small files of a file, with `If-None-Match` or `If-Match` so that it never overwrites what it did not mean to. It reads their sheet or their content, and deletes them.

## UC-6 Synchronise a library

The operator asks for a synchronisation. The worker reads the provider page by page, adopts what the service did not know, brings known files in line, removes at the end what the provider no longer has, and publishes `library_synchronised`.

## UC-7 Receive a provider notice

The provider posts a signed notice. The service checks the signature, queues a job, and the job reads the state of the file from the provider and applies it.

## UC-8 Operate the service

The operator reads health, the queue by job type and the metrics of the last hour; it receives `notification_generated` when a job ends `FAILED`; old records are deleted by retention.

## UC-9 Read grants and attachments through the bus

1. The ordering service publishes `issue_read_grant` or `store_attachment`, with its `request` and its namespace as `requester`.
2. The subscriber checks its signature as configured, validates it, stores it through the inbox and queues one job.
3. The worker issues the grant, or decides from `replace` and the attachment there now and writes it under the matching condition.
4. It publishes one answer in the same transaction: `read_grant_issued`, with the address sealed for the requester when its key is known, or `read_grant_refused`; `attachment_stored` with `request` and `requester`, or `attachment_refused`. When the job runs out of attempts, the answer is a refusal with `retries_exhausted`.

## Business rules

| Id | Rule |
|---|---|
| BR-1 | Every identifier that is a uuid is called `uuid`; no internal database identifier leaves the service |
| BR-2 | A library an identity may not see answers as if it did not exist |
| BR-3 | No message and no answer carries a credential of a provider; the only provider address the API returns is an upload grant, and a read grant redirects to one that lives a few minutes |
| BR-4 | Every change publishes its event in the same transaction, or neither happens |
| BR-5 | A pending file whose content has not arrived is not a deleted file |
| BR-6 | Languages are BCP 47 tags, the main one first; metadata are at most 64 pairs and 4 KiB |
| BR-7 | An order is run and answered once, however often it is delivered or its job runs |
| BR-8 | An order whose `replace` is `generated_only` never replaces an attachment written by a person, even one written while the order runs |
| BR-9 | A file deleted through the service is not brought back by a notice or a synchronisation while its mark is kept |
