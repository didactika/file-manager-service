---
title: Add a provider module
summary: How to add a storage provider to the service as a new module over the common core, what it must implement, how to register and turn it on, how to test it with the common suite, and how to add API routes of your own with extension modules.
order: 110
---

The service has two points of extension, both made to be used without changing the behaviour of the rest: *provider modules*, which teach it a new storage provider, and *extension modules*, which add API routes of a deployment of your own. This guide covers both. It is for developers who build their own image of the service.

## How a provider module is built

Every module extends one of two base classes of `src/modules/providers/core`:

| Base class | For | The module implements |
|---|---|---|
| `ObjectStoreProvider` | A store of objects under keys: a disk, a bucket, a container, a WebDAV folder | Five primitives on keys: `putObject`, `getObject`, `headObject`, `deleteObject`, `listKeys`; and `verifyLibrary` |
| `StorageProvider` | A provider with its own model, such as a video service | Every operation it supports: `verifyLibrary`, `reserve`, `write`, `stat`, `read`, `remove`, and the optional ones below |

`ObjectStoreProvider` does the rest on top of the five primitives: the layout `files/<uuid>/content` and `files/<uuid>/attachments/<kind>/<key>` under the prefix of the library, attachments, deletion of a file with its attachments, and listing for synchronisations. Six of the seven modules of the service are built this way; Bunny Stream extends `StorageProvider` directly.

What a module does not implement it leaves to the defaults of `StorageProvider`, which answer `501 not_supported` with the capability missing:

| Method | Default | Override to offer |
|---|---|---|
| `uploadGrant` | `501` | `direct_upload`: return `protocol`, `url`, `headers` and `expiresAt` |
| `signedReadUrl` | `null`: the service streams the content | `signed_urls`: return an address of the provider that expires |
| `copyFrom` | `501` | `copy_from_url` |
| `putAttachment`, `readAttachment`, `removeAttachment` | `501` | `attachments` (already done by `ObjectStoreProvider`) |
| `list` | `501` | `listing` (already done by `ObjectStoreProvider`) |
| `verifyNotice` | `501` | `webhooks`: check the signature and return the provider reference of the file, or `null` |
| `renditions` | The original only | `renditions` |
| `removeMany` | One by one | `batch_delete` |

Each module also declares:

| Member | Meaning |
|---|---|
| `name` | The name of the module, in the `provider` of a library, in the routes under `/v1/providers` and in `PROVIDERS` |
| `title` | A name for people, shown by `GET /v1/providers` |
| `terms` | The words of the provider: `block`, the name of the block that holds what is its own in a library and in a file (`example_store`); `library`, what it calls what identifies a library in it (`bucket`, `container`, `library_id`); `file`, what it calls what identifies a file (`key`, `blob`, `video_id`). The core writes and reads the block with them and never uses generic names |
| `capabilities` | The set of capabilities it offers; the API checks them before calling |
| `credentialNames`, `optionalCredentialNames` | The credentials a library asks for; `PUT …/credentials` refuses any other name |
| `settingsSchema` | A strict Zod schema of the settings of a library, with defaults. They travel in the block, next to the identifier of the library, and `GET /v1/providers/{provider}` publishes them as the JSON Schema of the block |
| `maxPageSize` | The largest page it lists in one call; 1000 by default |

## Steps

1. Create a folder `src/modules/providers/<name>/` with one class, for example `example-store.provider.ts`, extending `ObjectStoreProvider`:

   ```typescript
   @Injectable()
   export class ExampleStoreProvider extends ObjectStoreProvider {
       public readonly name = "example-store";

       public readonly title = "Example store";

       public readonly terms: ProviderTerms = { block: "example_store", library: "bucket", file: "key" };

       public readonly capabilities: ReadonlySet<Capability> = new Set<Capability>(["attachments", "listing"]);

       public readonly credentialNames: readonly string[] = ["api_key"];

       public readonly settingsSchema = z.object({ endpoint: z.url(), prefix: z.string().max(255).optional() }).strict();

       public constructor(private readonly calls: ProviderCallsService) {
           super();
       }

       public async verifyLibrary(library: LibraryContext): Promise<void> { /* one call that fails without access */ }

       protected async putObject(library: LibraryContext, key: string, body: Readable | Buffer, sizeBytes: number | null, mediaType: string): Promise<void> { /* … */ }

       protected async getObject(library: LibraryContext, key: string): Promise<ObjectContent> { /* 404 as ProblemError.notFound */ }

       protected async headObject(library: LibraryContext, key: string): Promise<StoredObject | null> { /* null when missing */ }

       protected async deleteObject(library: LibraryContext, key: string): Promise<void> { /* missing is not an error */ }

       protected async listKeys(library: LibraryContext, prefix: string, cursor: string | null, limit: number): Promise<KeyPage> { /* stable order */ }
   }
   ```

2. Make every call to the provider through `ProviderCallsService`: `calls.fetch(...)` for HTTP, or `calls.run(...)` around a client library. That is what limits calls to `PROVIDER_MAX_CONCURRENCY`, retries passing failures up to `PROVIDER_MAX_ATTEMPTS`, applies `PROVIDER_TIMEOUT_MS` to HTTP calls and writes each call to `operations.provider_call`. Pass `retry: false` for writes of content, whose stream cannot be sent twice, and `timeoutMs: null` for transfers of content. Turn off the retries of a client library, as the S3, Google Cloud Storage and Azure modules do, so calls are not retried twice.
3. Never put a credential, an address of the provider or its message in an error that reaches the API: a failed call becomes `502 provider_error` with a neutral `detail`, and the cause goes to the log only.
4. List the class in `MODULES` of `src/modules/providers/providers.module.ts`.
5. Add its name to `PROVIDER_NAMES` in `src/config/schemas/providers.schema.ts`. `PROVIDERS` accepts only the names of that list, and the default turns on every name in it.
6. Test it with the common suite. `tests/support/provider-harness.ts` exports `objectStoreContract`, the suite every object store passes: it opens the library, writes, reads, describes and deletes a file with its attachments, answers `404` for a missing file, signs addresses that serve the content when it can, and accepts a direct upload with the grant when it can. Add a `describe` to `tests/providers/object-stores.spec.ts` that builds your module with `testConfig()` and `testCalls()` and a library on a real server or a simulator, as the other modules do.
7. Document its block, settings, credentials and limits in the README, add the schemas of its block to `docs/api/openapi.yaml`, and run the checks of `CONTRIBUTING.md`: `npm run lint`, `npm run typecheck`, `node tools/validate-contracts.mjs` and `npx vitest run`.

A module that is shipped but not in `PROVIDERS` is not loaded: a library of it cannot be registered, and the existing ones answer `422 provider_not_available`.

## Rules every module follows

| Rule | Why |
|---|---|
| `verifyLibrary` makes one call that fails without access | Credentials are checked against it before they are kept |
| `stat` returns `null` when the provider does not have the file, `ready: false` with `received: true` while it processes it, and `failed: true` when it gave up | A `pending_upload` file is never taken for deleted, any other that is gone is removed, and a failure stands until the provider says the content is ready |
| `signedReadUrl` returns an address with a signature and an expiry, or `null` when the library cannot sign; never a plain address. `capabilitiesOf` leaves out `signed_urls` for a library without what signing needs | A grant never outlives its expiry or revocation |
| A listed attachment says its `origin` | What is the provider's own (such as Bunny's `-auto` captions) stays in the module |
| Deleting what is not there is not an error | Deletions are repeated after failures |
| `listKeys` returns keys in a stable order, with a cursor for the next page | Synchronisations go page by page and resume |
| A key never leaves the library | The local module, for example, refuses any path outside its directory |
| Nothing is written whole to memory | Content is passed on as a stream |

## Extension modules

An *extension module* adds API routes over the same services of the core, without touching its files. Each one is a folder `src/modules/extensions/<name>/` whose `index` file exports a NestJS module named `ExtensionModule`. The repository ships none.

1. Create `src/modules/extensions/<name>/index.ts` exporting `ExtensionModule`. Its name uses lowercase letters, digits and `-`.
2. Build the image with it.
3. List it in `EXTENSION_MODULES` of the API, separated by commas from any other.

The API loads the listed modules when it starts, after its own, and logs `Loaded the extension <name>`. A name that does not exist, or a folder that does not export `ExtensionModule`, stops the API at start. The routes of an extension go through the same authentication, rate limits and error format as the rest; give each one its scope with the decorators of the `auth` module. Only the API loads extensions; the worker, publisher and subscriber do not.
