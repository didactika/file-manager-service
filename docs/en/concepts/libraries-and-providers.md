---
title: Libraries and providers
summary: What a library is, what a provider module is, what each of the seven modules can and cannot do, how the content is laid out at the provider and how credentials are kept with a master key or mounted secrets.
order: 20
---

The service keeps files at *providers*, the storage services that hold the content. Each provider is reached through a *provider module*, and files are grouped in *libraries*. This page explains the three ideas and how the credentials of a library are kept.

## Libraries

A *library* is a container of files at a provider: a bucket of S3 or Google Cloud Storage, a container of Azure, a storage zone of Bunny Storage, a video library of Bunny Stream, a folder of a WebDAV server or a directory of the local disk. It exists at the provider first; the service *registers* it.

A library is named everywhere by two things: its `provider`, the name of the module that reaches it, and its `external_id`, what identifies it at that provider, such as the name of a bucket or the id of a video library. The two together are one library and no other, and they never change. Routes write them as `/v1/libraries/{provider}/{external_id}`, events and files as `"library": { "provider": …, "external_id": … }`, and the library lists of keys and tokens as `<provider>/<external id>`. The `external_id` has no spaces or slashes and is not `.` or `..`; any other character an address does not take as it is goes percent-encoded.

A library has two kinds of fields:

| Fields | Meaning | Example |
|---|---|---|
| `provider`, `external_id`, `name` | What every provider shares: the name of the module, what identifies the library there and a name for people | `s3`, `media-example`, `Media` |
| The block of the provider | What is the provider's own, under the name of the provider and in its words: where the library is there, and the *settings* of its module | `"s3": { "bucket": "media-example", "region": "eu-west-1" }` |

So the library `s3/media-example` is the bucket `media-example` reached through the S3 module, and `bunny-stream/100001` the video library `100001` of Bunny Stream, which says so in `"bunny_stream": { "library_id": "100001" }`. Each module has its own block and its own word for where a library is, and that field of the block is the `external_id` of the library:

| Module | Block | Where the library is |
|---|---|---|
| `local` | `local` | `directory` |
| `s3` | `s3` | `bucket` |
| `gcs` | `gcs` | `bucket` |
| `azure-blob` | `azure_blob` | `container` |
| `webdav` | `webdav` | `base_path` |
| `bunny-storage` | `bunny_storage` | `storage_zone` |
| `bunny-stream` | `bunny_stream` | `library_id` |

The rest of the block are the settings of the module, such as the region of a bucket or a prefix under which every key is written. They are checked against the module when they are written; an unknown setting is refused. Where a library is at its provider never changes: another place is another library, with another address. A client that only manages files can ignore the block; moving to another provider is registering another library, and the routes change only in the two pieces that name it.

Removing a library (`DELETE /v1/libraries/{provider}/{external_id}`) removes from the service the library, its credentials and the records of its files, attachments and grants. The content at the provider is not touched.

## Provider modules

A *provider module* is the part of the service that speaks to one provider. Every module answers the same questions: reserve a file, give an upload grant, tell the state of a file, read it, delete it, sign a read address, keep attachments, list the library. What a module can do it declares as *capabilities*:

| Capability | Meaning |
|---|---|
| `direct_upload` | The client sends the content straight to the provider, with an upload grant the module signs |
| `resumable_upload` | That upload can be resumed after a cut (TUS) |
| `signed_urls` | The module can sign an address of the provider for reading, so a read grant redirects to it |
| `renditions` | The provider offers versions of the content besides the original |
| `attachments` | The library keeps attachments |
| `webhooks` | The provider sends signed notices |
| `batch_delete` | The provider deletes many objects in one call |
| `copy_from_url` | The provider fetches the content from an address itself |
| `listing` | The library can be listed, which a synchronisation needs |

An operation the module of a library cannot do answers `501 not_supported`, and `detail` names the capability. `GET /v1/providers` lists the modules of a deployment, and `GET /v1/providers/{provider}` describes one: its capabilities, the name of its block, the field that says where a library and a file are at the provider, the JSON Schema of the block a library is registered with, and the credentials it takes. A client can build a registration from that answer without knowing the provider beforehand.

| Module | `direct_upload` | `resumable_upload` | `signed_urls` | `renditions` | `attachments` | `webhooks` | `batch_delete` | `copy_from_url` | `listing` |
|---|---|---|---|---|---|---|---|---|---|
| `local` | | | | | Yes | | Yes | | Yes |
| `s3` | Yes | | Yes | | Yes | | Yes | | Yes |
| `gcs` | Yes | | Yes | | Yes | | Yes | | Yes |
| `azure-blob` | Yes | | Yes | | Yes | | Yes | | Yes |
| `webdav` | | | | | Yes | | | | Yes |
| `bunny-storage` | | | Yes | | Yes | | | | Yes |
| `bunny-stream` | Yes | Yes | Yes | Yes | Yes | Yes | | Yes | Yes |

`batch_delete` is declared by the local, S3, Google Cloud Storage and Azure modules; of them, only S3 sends many keys in one call to the store (up to 1000), and the others delete one object after another.

A deployment turns modules on with `PROVIDERS`; all seven by default. A module that is not turned on cannot be used to register a library, and the libraries already registered with it answer `422 provider_not_available`.

### What each module does

**`local`**, *Local disk*. One directory per library under `LOCAL_STORAGE_ROOT`; `local.directory` must be a plain directory name. It needs no credential, and the directory is created when the library is registered. A disk cannot sign an address, so the content goes through the service both ways. Writes go to a temporary file first and are renamed when complete, so a cut upload leaves nothing half written. It serves tests and installations on one machine; every process that reads or writes the library (the API and the worker) must see the same directory.

**`s3`**, *S3 and compatible object stores*: Amazon S3 and any store that speaks its API, such as MinIO, Cloudflare R2, Wasabi or SeaweedFS. The library is a bucket; `endpoint` names the store when it is not Amazon, and `force_path_style` writes the bucket in the path instead of the host name, which many compatible stores need. Uploads are signed `PUT` addresses and reads signed `GET` addresses, so no byte goes through the service. One signed upload carries at most 5 GiB. Deletions go 1000 keys per call.

**`gcs`**, *Google Cloud Storage*, with its own API. The library is a bucket and the credential is the JSON key of a service account. Uploads and reads use V4 signed addresses. `api_endpoint` points the module at another address, and `emulator: true` is meant for a local emulator only.

**`azure-blob`**, *Azure Blob Storage*. The library is a container; the credentials are the name of the storage account and one of its keys. Uploads and reads use SAS addresses (shared access signatures) that expire; one upload carries at most 5000 MiB, sent with the header `x-ms-blob-type: BlockBlob`. `endpoint` points the module at an emulator or another cloud.

**`webdav`**, any *WebDAV* server, such as Nextcloud, ownCloud, Apache, nginx or rclone. The library is a folder under `base_url`, created if needed; the credentials are a user and its password, or an application password. WebDAV cannot sign an address, so the content goes through the service both ways. Listing walks the folders one by one.

**`bunny-storage`**, *Bunny Storage*. The library is a storage zone and the credential is its password; `storage_endpoint` is the address of the region of the zone. The store cannot sign an upload, so uploads go through the service. Reads redirect to a signed address of the pull zone of the zone when the setting `pull_zone_url` and the credential `token_key` (the token authentication key of the pull zone) are both set; otherwise reads go through the service too. The store gives a checksum of each object, which becomes the `sha256` of the file.

**`bunny-stream`**, *Bunny Stream*, a provider of videos. The library is a video library and the credential is its API key. Creating a file creates a video; the client uploads it with TUS straight to Bunny, with a signature that expires; Bunny can also fetch a video from an address. Bunny encodes every video: a file becomes `available` when the encoding finishes, and Bunny's own status, the resolutions and whether MP4 copies exist are shown in the `bunny_stream` block of the file, with the `video_id` Bunny gives the video. When the library keeps MP4 copies, they are renditions named `play_<resolution>`, such as `play_720p`. Reads go to the delivery network named by `cdn_hostname`, signed with `token_key` when it is set. Its only kind of attachment is `caption`: a caption is uploaded to Bunny with the key as its language code. Bunny's notices are checked with an HMAC of the body, using the credential `webhook_secret`. Folders do not exist at Bunny: the folder of a file lives only in the service, and files adopted by a synchronisation have none.

[Providers](page:reference/providers) lists the settings, credentials and limits of each module.

## How content is laid out

The object stores (`local`, `s3`, `gcs`, `azure-blob`, `webdav`, `bunny-storage`) share one layout under the optional `prefix` of the library:

| Key | What it holds |
|---|---|
| `files/<uuid>/content` | The content of a file created by the service |
| `files/<uuid>/attachments/<kind>/<key>` | Its attachments |
| `.file-manager/attachments/<fingerprint>/<kind>/<key>` | The attachments of a file adopted from the store, whose key the service did not choose |

Files created at the provider outside the service keep their own keys; a synchronisation adopts them with the name and folder their key gives. Bunny Stream keeps each file as a video named by Bunny's own identifier.

## Credentials

A library of every module but `local` needs credentials, written with `PUT /v1/libraries/{provider}/{external_id}/credentials` and never returned. Before keeping them, the service checks that they open the library: a call to the provider that must succeed. The answer, and every read of the library, says only the name of each credential, where it comes from, when it was set and, for a value of at least 12 characters, its last four characters.

A credential is given in one of two forms:

| Form | Written as | Kept as | Read |
|---|---|---|---|
| A value | The secret itself | Encrypted with AES-256-GCM under the master key, in the table `file_manager.library_credential` | Decrypted when a call to the provider needs it, only for that call |
| A reference | `secret:<name>` | The name only | From the file `<name>` of `SECRETS_DIR`, each time it is used |

The *master key* is 32 random bytes in base64, in the file named by `SECRET_MASTER_KEY_FILE`, which never enters the database. The API and the worker read it at start and refuse to start when it is not 32 bytes. A stolen database therefore gives no credential. Losing the master key loses every credential written as a value: give the libraries their credentials again.

A reference suits a platform with its own store of secrets, such as Kubernetes secrets mounted as files: the secret is changed at the platform and read on its next use, with nothing to rewrite in the service. A reference names a file of `SECRETS_DIR` with letters, digits, `.`, `_` and `-`; a final line break in the file is ignored.

Credentials are set one name at a time: writing some leaves the others as they were. A required credential that has never been set and is missing from the request answers `400`. Rotating a credential is writing it again. [Register a library](page:guides/register-a-library) shows the calls.
