# Architecture

## Processes

One image, four processes, plus the migration image. Each process loads only the
modules it uses and validates only the variables it reads.

```plantuml
@startuml
skinparam componentStyle rectangle
actor Client
cloud "Storage provider" as provider
queue "RabbitMQ" as broker
database "PostgreSQL\nfile_manager · operations · resilientmq" as db

node "api process" as apiNode {
  [HTTP API v1] as api
}
node "worker process" as workerNode {
  [Background jobs] as worker
}
node "publisher process" as publisherNode {
  [Outbox relay] as publisher
}
node "subscriber process" as subscriberNode {
  [Order intake] as subscriber
}

Client --> api : HTTPS, key or JWT
Client ..> provider : content, with a signed grant
provider --> api : signed notices
api --> db
api --> provider : reserve, sign, delete
worker --> db
worker --> provider : state, listing
publisher --> db : claim outbox rows
publisher --> broker : facts
broker --> subscriber : orders
subscriber --> db : inbox, one job per order
@enduml
```

## Modules

| Module | Responsibility |
|---|---|
| `auth` | The guard every route goes through: service keys (Argon2id, reloaded on change) and JWTs; scopes; library access |
| `audit` | Who did what, and every refusal, written in batches |
| `secrets` | AES-256-GCM encryption of provider credentials with an external master key; references to a mounted secret directory |
| `providers` | The provider core and the seven modules; `ProviderCallsService` limits, retries and logs every call |
| `libraries` | Registration, settings, credentials, synchronisation requests; `LibraryResolver` opens a library for a call |
| `files` | Creation with upload grant, reads, changes, deletion, refresh, batches; `FileStateService` applies what a provider says and publishes facts |
| `folders`, `attachments`, `grants`, `uploads`, `webhooks`, `tasks` | One feature each |
| `events` | `EventOutbox` writes facts in the transaction of the change; the publisher sends them; the keys that sign messages and seal fields |
| `orders` | The subscriber: validates `issue_read_grant` and `store_attachment`, stores them through the inbox and queues one job each; `OrderAnswers` writes the one answer of an order |
| `queue`, `worker` | The PostgreSQL job queue and the runners of each job type; the runners of the orders live in `grants` and `attachments` |
| `operations` | Queue, metrics, health |
| `extensions` | API modules added by configuration (`EXTENSION_MODULES`) without touching the core |

## The provider core

```plantuml
@startuml
abstract class StorageProvider {
  name, title, capabilities
  credentialNames, settingsSchema
  verifyLibrary() reserve() write() stat() read() remove()
  uploadGrant() signedReadUrl() copyFrom()
  putAttachment() readAttachment() removeAttachment()
  list() verifyNotice() renditions()
}
abstract class ObjectStoreProvider {
  putObject() getObject() headObject()
  deleteObject() listKeys()
}
StorageProvider <|-- ObjectStoreProvider
StorageProvider <|-- BunnyStreamProvider
ObjectStoreProvider <|-- LocalProvider
ObjectStoreProvider <|-- S3Provider
ObjectStoreProvider <|-- GcsProvider
ObjectStoreProvider <|-- AzureBlobProvider
ObjectStoreProvider <|-- WebdavProvider
ObjectStoreProvider <|-- BunnyStorageProvider
class ProviderRegistry
class ProviderCallsService
ProviderRegistry o-- StorageProvider
StorageProvider ..> ProviderCallsService : every call
@enduml
```

A store of objects under keys implements five primitives and gets files, attachments
and listing from `ObjectStoreProvider`, with one layout everywhere:
`files/<uuid>/content` and `files/<uuid>/attachments/<kind>/<key>` under the optional
prefix of the library. What a module cannot do it leaves to the defaults, which answer
`501` with the capability missing.

## Uploading a file

```plantuml
@startuml
participant Client
participant "api" as api
database PostgreSQL as db
participant Provider
participant "worker" as worker

Client -> api : POST /v1/libraries/{library}/files
api -> Provider : reserve
api -> Provider : sign an upload grant
api -> db : file (pending), upload, first check, file_created\n— one transaction
api --> Client : file + upload grant
Client -> Provider : content
alt the provider sends notices
  Provider -> api : signed notice
  api -> db : queue PROVIDER_NOTIFICATION
end
worker -> Provider : state of the file
worker -> db : file available, file_available\n— one transaction
@enduml
```

## Reading with a grant

```plantuml
@startuml
participant "Other system" as other
participant "api" as api
database PostgreSQL as db
participant Provider

other -> api : GET /v1/content/{token}
api -> db : UPDATE … uses + 1 WHERE valid\n(one statement)
alt the provider can sign
  api -> Provider : sign for READ_URL_SECONDS
  api --> other : 302 Location
  other -> Provider : content, with ranges
else it cannot
  api -> Provider : read
  api --> other : 200, content streamed
end
@enduml
```

## Facts

Every change writes its fact to `resilientmq.outbox_events` inside its own transaction.
The publisher claims pending rows with a lease and a fencing token, sends them to the
topic exchange with the routing key `<EVENT_NAMESPACE>.<name>`, and records the
library's delivery metrics. A fact is published if and only if its change was saved.

## Security

| Threat | Control |
|---|---|
| Stolen database | Provider credentials encrypted with a key outside it; tokens of grants and uploads kept as SHA-256; service keys as Argon2id |
| Leaked provider address | Read grants redirect to addresses signed for minutes; no event carries one |
| Request forgery to internal hosts | `source_url` must be HTTPS to a public host, or one of an allow list |
| Forged notices | HMAC signature per library, and the state is read from the provider anyway |
| Brute force | Argon2id, rate limit per identity and address, refusals audited |
| Escalation | Scopes per action, libraries per identity; unknown libraries answer 404 |
| Container | Non-root, read-only root, no capabilities, `no-new-privileges`, seccomp `RuntimeDefault` |
