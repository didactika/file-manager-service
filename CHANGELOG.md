# Changelog

Every change that matters to whoever deploys or calls the service. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow
[Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-12

First version.

### Added

- HTTP API v1: providers, libraries and their credentials, files one by one and in
  batches, folders, attachments, read grants, uploads through the service, provider
  notices, tasks, queue, metrics and health.
- Provider modules: local disk, S3 and compatibles, Google Cloud Storage, Azure Blob
  Storage, WebDAV, Bunny Storage and Bunny Stream, all passing one common test suite.
- Direct uploads to the provider with signed grants (TUS for Bunny Stream, signed `PUT`
  for object stores), and streamed uploads, never stored, for providers that cannot sign.
- Read grants that expire, count their uses and can be revoked, redirecting to an
  address the provider signs for a few minutes.
- Conditional attachments (`If-Match`, `If-None-Match`) and batches of attachments.
- Synchronisation on demand that adopts files created outside the service and never
  brings back deleted ones; refresh of a single file.
- Service keys kept as Argon2id fingerprints and rotated without restart; JWTs of a
  trusted issuer; scopes per action and per library; rate limits; audit of every refusal.
- Provider credentials encrypted with an external master key or read from a mounted
  secret directory.
- Facts written to an outbox in the same transaction as their change and published to
  RabbitMQ: library, file, attachment and synchronisation events, and
  `notification_generated` for failed jobs.
- PostgreSQL queue for notices, upload checks, synchronisations, batches and retention.
- Docker image with a read-only root file system, Docker Compose and Kubernetes
  manifests, OpenAPI and AsyncAPI contracts checked by the tests.
