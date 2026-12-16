---
title: Overview
summary: What the file manager service is, what it takes in and gives back, the providers it works with, the pieces it is made of and the words this documentation uses.
order: 10
---

The file manager service is one HTTP API to create, organise, read, share and delete files at a storage provider. An application talks to the service; the service talks to the provider. The application never handles the credentials of the provider, never uses the provider's own software library, and in most cases never sends the content through its own servers.

The service keeps a record of every file: its `uuid`, name, folder, metadata and state. That record is what makes listing, filtering and access rules the same for every provider. The content itself always stays at the provider.

## What it takes in and what it gives back

| You give | You get |
|---|---|
| A *library*: a container of files at a provider, such as a bucket or a video library, and its credentials | A library named by its provider and by what identifies it there, such as `s3/media-example` or `bunny-stream/100001`, and used through the same routes whatever its provider. The credentials are kept encrypted and never returned |
| The name and media type of a new file | The record of the file, in the state `pending_upload`, and an *upload grant*: where and how to send the content, valid for `UPLOAD_GRANT_SECONDS` |
| The content, sent as the upload grant says | The file becomes `available`, and the event `file_available` is published |
| Or an HTTPS address to copy the content from | The provider copies the content itself, for the providers that can |
| A request to read a file | A *read grant*: an address of the service that works without a credential, for a time and a number of uses you choose |
| Captions, thumbnails or other small files | *Attachments* of the file, kept at the provider, written only under the conditions you set |
| Changes, moves and deletions, one by one or by thousands | The new state, and one event per real change |

There are three ways to work with it:

- the HTTP API v1, with a service key or a token of an identity provider you trust;
- the events it publishes on a RabbitMQ message bus, to react to what happens to files;
- four *orders* it takes from the bus, `issue_read_grant`, `revoke_read_grant`, `store_attachment` and `read_attachment`, so that another service can read a file, give its grants back, store an attachment and read one without calling the API.

## The providers

Each provider is a *provider module* of the service. A deployment turns on the ones it needs with `PROVIDERS`.

| Module | Provider | A library is | The content travels |
|---|---|---|---|
| `local` | A disk of the service | A directory under `LOCAL_STORAGE_ROOT` | Through the service, both ways |
| `s3` | Amazon S3 and the stores that speak its API (MinIO, Cloudflare R2, Wasabi, SeaweedFS…) | A bucket | Straight to the store, with signed addresses |
| `gcs` | Google Cloud Storage | A bucket | Straight to the store, with signed addresses |
| `azure-blob` | Azure Blob Storage | A container | Straight to the store, with signed addresses |
| `webdav` | Any WebDAV server | A folder under a base address | Through the service, both ways |
| `bunny-storage` | Bunny Storage | A storage zone | Uploads through the service; reads straight from the pull zone when a token key is set |
| `bunny-stream` | Bunny Stream, a video provider | A video library | Straight to Bunny with a resumable TUS upload; reads from its delivery network |

[Libraries and providers](page:concepts/libraries-and-providers) explains what each module can and cannot do, and [Providers](page:reference/providers) lists their settings and credentials.

## What happens to a file

1. A client asks for a new file in a library. The service writes its record as `pending_upload` with a first check queued, has the provider reserve it, and then publishes `file_created`.
2. The client sends the content as the upload grant says: to the provider directly, or to the service, which passes it on as it arrives.
3. The service learns that the content arrived: from the answer of the upload through the service, from a signed notice of the provider, or by checking the provider itself, every few seconds while the file is new. The file becomes `available` and `file_available` is published.
4. Whoever needs to read it asks for a read grant. Each use of the grant redirects to an address the provider signed for `READ_URL_SECONDS`, or streams the content when the provider cannot sign.
5. Changes publish `file_updated` with only what changed; a deletion removes the file at the provider too and publishes `file_deleted`.

[How it works](page:concepts/how-it-works) follows this in detail, and [Files and their life](page:concepts/files-and-their-life) gives every state and event.

## The pieces

The service is written in TypeScript with NestJS. It is one container image that runs as four processes, plus a second image that prepares the database.

| Piece | What it does |
|---|---|
| `api` | Answers the HTTP API v1: libraries, files, folders, attachments, read grants, uploads through the service, provider notices, tasks, queue, metrics and health. It keeps no state of its own, so several copies can run side by side |
| `worker` | Takes work from the queue: upload checks, provider notices, synchronisations, large batches, the orders taken from the bus and the deletion of old records. Several copies can run together |
| `publisher` | Sends the events written to the outbox to RabbitMQ. Not needed with `EVENTS_ENABLED=false` |
| `subscriber` | Takes the orders `issue_read_grant`, `revoke_read_grant`, `store_attachment` and `read_attachment` from RabbitMQ and queues one job per order for the worker. Not needed when no service sends orders |
| `keys` | A command of the same image that creates service keys and the keys of the messages, prints them and exits |
| PostgreSQL | Holds the libraries, files, attachments, grants, tasks, the queue of work and the messages, in three schemas |
| RabbitMQ | The message bus. Needed only for events and orders |
| Migration image | Applies the database changes before a new version starts |

## Glossary

| Term | Meaning |
|---|---|
| Provider | A storage service that keeps the content: a disk, an object store, a WebDAV server, a video service |
| Provider module | The part of the service that speaks to one provider. Each module declares its *capabilities* |
| Capability | Something a provider module can do, such as `direct_upload` or `signed_urls`. An operation the module of a library cannot do answers `501` |
| Library | A container of files at a provider, registered in the service and named by its `provider` and its `external_id`, what identifies it at the provider |
| Block of the provider | What is the provider's own in a library and in a file, under the name of the provider and in its words: `s3` with `bucket` and `key`, `bunny_stream` with `library_id` and `video_id`. It says where the library or the file is at the provider, and the settings of the module |
| Credential | A secret a provider asks for, such as an access key. Written through the API, never returned |
| Master key | 32 random bytes, kept in a file outside the database, that encrypt the credentials |
| Secret reference | A credential written as `secret:<name>`: the name of a file in `SECRETS_DIR`, read when it is used |
| File | The record the service keeps of one piece of content at a provider, identified by its `uuid` |
| Folder | A path inside a library, such as `courses/2026`, that groups files |
| Metadata | Up to 64 pairs of a key and a text value, 4 KiB in total, set by whoever manages the file |
| Language tag | A BCP 47 tag, such as `es` or `pt-BR`, naming a language. A file has a list of them, the main one first |
| Rendition | A version of the content that the provider offers: `original` always, and for Bunny Stream the encoded MP4 copies such as `play_720p` |
| Upload grant | Permission to send the content of a file: an address, a protocol, headers and an expiry |
| Signed address | An address of the provider that carries a signature and an expiry, so it works without a credential for a short time |
| TUS | An open protocol for uploads that can be resumed after a cut; Bunny Stream uses it |
| Upload through the service | For providers that cannot sign: the client sends the content to `PUT /v1/uploads/{token}` and the service passes it on as a stream |
| Read grant | An address of the service, `/v1/content/{token}`, that lets whoever holds it read one rendition of one file until it expires, is revoked or runs out of uses |
| Token (of a grant or upload) | A random text of 256 bits inside an address. The service keeps only its SHA-256 fingerprint |
| Attachment | A small file kept next to a file, named by a kind and a key, such as `caption/es-auto` or `thumbnail/default` |
| Origin | Whether an attachment was written by a person (`manual`) or by an automatic process (`generated`) |
| ETag | The fingerprint of the content of an attachment, quoted, sent back in `If-Match` to write only if nobody changed it |
| Synchronisation | A comparison of a library with its provider, asked for through the API, that adopts the files created outside the service |
| Provider notice | A signed message a provider sends to the service when something happens to a file; only Bunny Stream sends them |
| Task | Work too long to finish inside a call, such as a synchronisation, followed with `GET /v1/tasks/{uuid}` |
| Job | One unit of background work stored in the queue, such as "check whether the content of this file arrived" |
| Queue | The table of PostgreSQL where jobs wait; it survives restarts |
| Attempt | One run of a job that ended in an error. A job has `WORKER_MAX_ATTEMPTS` attempts |
| Lease | The reservation a worker holds on a job while it runs it; it expires if the worker dies |
| Event | A message the service publishes to tell that something happened, such as `file_available` |
| Order | A message that asks the service to do something: `issue_read_grant`, `revoke_read_grant`, `store_attachment` or `read_attachment` |
| Message bus | The RabbitMQ broker through which events and orders travel |
| Exchange | The place on RabbitMQ where messages are published; queues receive copies of the messages whose routing key they asked for |
| Routing key | The label of a message on the bus, `<namespace>.<name>`, such as `file-manager.file_available` |
| Namespace | The first part of the routing keys of one service, `file-manager` by default (`EVENT_NAMESPACE`) |
| Outbox | A table where an event is written in the same database transaction as the change it tells about; the publisher sends it afterwards |
| Inbox | A table that remembers the orders already received, so that a repeated delivery does nothing twice |
| Idempotency | Asking twice gives the same result as asking once |
| Service key | A random credential created by the operator, of the form `fmk_<id>.<secret>`, sent in the `Authorization` header |
| JWT | A signed token issued by an identity provider, accepted as a credential when an issuer is configured |
| Scope | A permission attached to a credential, such as `files:read` |
| Sealed field | A field of a message encrypted so that only its receiver can read it |
| Retention | How long a kind of record is kept before the service deletes it |

## Where to go next

- [Installation](page:getting-started/installation) to run the service with Docker Compose or Kubernetes.
- [First request](page:getting-started/first-request) to register a library, upload a file and read it, from nothing.
- [Libraries and providers](page:concepts/libraries-and-providers) to choose a provider module.
- [API reference](page:reference/api) and [events reference](page:reference/events) for every endpoint and message.
