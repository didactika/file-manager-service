---
title: Compatibility
summary: The versions of Node.js, PostgreSQL, RabbitMQ and the API and message contracts the service works with, what a service that sends orders must do, and how to upgrade.
order: 50
---

This page describes the `main` branch of the repository. The latest release, `1.0.0`, and its published images do not have the changes listed as unreleased in `CHANGELOG.md`.

## Runtime and infrastructure

| Component | Version | Notes |
|---|---|---|
| Node.js | 20.19 or later | The images use `node:24-alpine`, and the continuous integration runs on Node.js 24 |
| PostgreSQL | 17 | The version of the Compose file and of the tests |
| RabbitMQ | 4 | The version of the Compose file and of the tests. Not needed with `EVENTS_ENABLED=false` |

## Contracts

| Contract | Version | File |
|---|---|---|
| HTTP API, under `/v1` | OpenAPI 3.1.0, contract version 1.0.0 | [OpenAPI document](asset:api/openapi.yaml) |
| Messages | AsyncAPI 3.0.0, contract version 1.0.0 | [AsyncAPI document](asset:api/asyncapi.yaml) |

The contract version does not change with the unreleased breaking changes: read `CHANGELOG.md` before upgrading a client.

## The other services

The service calls no other service of the organisation: it works with its storage providers, its database and, when events are on, its broker. A service that sends it orders publishes them as the AsyncAPI document says: the routing key of the order in the AMQP `type` property and the `uuid` of the message in `messageId`.

## Upgrade from 1.0.0

1. Read the `Unreleased` section of `CHANGELOG.md`.
2. Adapt the clients of the API and the consumers of the events. Among the breaking changes: a library is named by its provider and its `external_id` (`/v1/libraries/{provider}/{external_id}`, and `library: {provider, external_id}` in files and events), every list answers a HAL page (`data`, `pagination`, `_links`), the file status `pending` is renamed `pending_upload` and there are new statuses, a read grant that no longer works answers `410 grant_gone` with its `reason`, what belongs to a provider travels in a block named after it, `languages` is gone from files and `duration_seconds` is now `media.duration_seconds`.
3. Update the configuration. No variable of `1.0.0` is removed or renamed, and:

   - The library lists of service keys and tokens name `<provider>/<external_id>`, or `<provider>` alone for every library of a provider.
   - A deployed subscriber with `EVENT_SIGNATURE_CHECK=off` starts only with `EVENT_SIGNATURE_CHECK_OFF_ACCEPTED=true`.
   - A requester that signs its orders lists each order it sends, such as `file-manager.read_attachment`, among its `types` in `EVENT_TRUSTED_KEYS_FILE`.
   - A webhook set at Bunny with the previous address is set again with `PUT /v1/providers/bunny-stream/video-libraries/{id}/webhook`.

4. Stop the processes of `1.0.0`: the migrations rename and drop columns and values they use.
5. Run the migration image of the new version. `1.0.0` has two migrations and `main` adds 12.
6. Start the new processes.

Expected result: the migration ends without errors, and `GET /health/ready` answers `200`.
