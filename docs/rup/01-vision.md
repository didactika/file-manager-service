# Vision

## The problem

Applications that handle media and documents end up tied to one storage provider: its
SDK spreads through the code, its credentials end up in several places, uploads go
through the application's own servers and fill their disks and their network, and
moving to another provider means rewriting.

## The product

**One API to create, organise, read, share and delete files at any storage provider,
without the bytes going through the server.**

| Stakeholder | Needs | How the service answers |
|---|---|---|
| Application developers | One API whatever the provider | Libraries, files, folders and attachments with the same shape everywhere |
| Operators | Control over cost and risk | Content straight to the provider; credentials only in the service; limits, audit, metrics |
| Integrators | React to what happens to files | Facts on a message broker, with a contract |
| Security | No credential exposed, everything traceable | Write-only credentials, grants that expire, signed notices, audit of refusals |

## Qualities

| Quality | Target | Measured |
|---|---|---|
| Bandwidth | No byte through the service when the provider can sign | Signed uploads and reads for S3, GCS, Azure and Bunny |
| Memory | Constant whatever the size of the content | +61 MiB for a 1 GiB stream ([performance](../performance.md)) |
| Latency | Reads of the service's records under 10 ms at p95 | 9 ms for one file, 50 ms for a page of 50 |
| Correctness | Every provider behaves the same | One common suite, 39 tests, real servers or a simulator |
| Portability | Runs anywhere with neutral defaults | Docker, Compose, Kubernetes; every name configurable |

## Out of scope

- Transcoding, captioning, transcription or any processing of the content: the service
  publishes facts and other services do that.
- Deciding who may see what inside an application: the service checks credentials,
  scopes and libraries; finer rules belong to the application.
- Keeping copies of the content.
