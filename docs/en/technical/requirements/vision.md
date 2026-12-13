---
title: Vision
summary: The problem the service solves, the product in one sentence, who needs it and what for, the qualities it aims at with what was measured, and what it leaves out.
order: 10
---

# Vision

This document states what the service is for. Everything in the other technical documents follows from it.

## The problem

Applications that handle media and documents end up tied to one storage provider:

- the provider's software library spreads through their code;
- its credentials end up in several places;
- uploads pass through the application's own servers and fill their disks and their network;
- moving to another provider means rewriting.

## The product

**One API to create, organise, read, share and delete files at any storage provider, without the bytes going through the server.**

A client asks the service for a file and receives a permission to upload its content straight to the provider. Other systems receive read grants: addresses of the service that expire, can be revoked and redirect to an address the provider signed for a few minutes. The credentials of the providers never leave the service, and every change is published as an event on a message broker.

## Who needs it

| Stakeholder | Needs | How the service answers |
|---|---|---|
| Application developers | One API whatever the provider | Libraries, files, folders and attachments with the same shape everywhere |
| Operators | Control over cost and risk | Content straight to the provider; credentials only in the service; limits, audit, metrics |
| Integrators | React to what happens to files, and work with files without the API | Events on a message broker, with a contract; two orders for read grants and attachments |
| Security | No credential exposed, everything traceable | Write-only credentials, grants that expire, signed notices, signed and sealed messages, audit of refusals |

## Qualities

| Quality | Target | Measured |
|---|---|---|
| Bandwidth | No byte through the service when the provider can sign | Signed uploads and reads for S3, Google Cloud Storage, Azure and Bunny |
| Memory | Constant whatever the size of the content | 61 MiB more than 282 MiB at rest for a stream of 1 GiB, on a laptop ([Performance](page:studies/performance)) |
| Latency | Reading one record of the service under 10 ms at p95 | 9 ms for one file at p95, with 16 clients on a laptop; a page of 50 files, a larger read, takes 50 ms at p95 |
| Correctness | Every provider behaves the same | One common suite for the object stores, run against real servers or simulators |
| Portability | Runs anywhere with neutral defaults | Docker, Compose, Kubernetes; every name configurable |

## What it leaves out

- Transcoding, captioning, transcription or any processing of the content: the service publishes events, and other services do that work.
- Deciding who may see what inside an application: the service checks credentials, scopes and libraries; finer rules belong to the application.
- Keeping copies of the content: the content is only at the provider.
- Copying or moving content between libraries or providers.
