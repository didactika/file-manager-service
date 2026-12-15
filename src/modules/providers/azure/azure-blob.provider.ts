import {
    BlobSASPermissions,
    BlobServiceClient,
    StorageSharedKeyCredential,
    generateBlobSASQueryParameters,
    type ContainerClient,
    type ListBlobsFlatSegmentResponse,
} from "@azure/storage-blob";
import { Injectable } from "@nestjs/common";
import { Readable } from "node:stream";
import { z } from "zod";
import { ProblemError } from "../../../shared/http/problem.error";
import HashUtils from "../../../shared/utils/hash.utils";
import { ObjectStoreProvider } from "../core/object-store.provider";
import type { KeyPage, StoredObject } from "../../../types/providers/object-store.types";
import { ProviderCallsService } from "../core/provider-calls.service";
import type { Capability, LibraryContext, NewObject, ObjectContent, ProviderTerms, UploadGrant } from "../../../types/providers/provider.types";

const SINGLE_PUT_LIMIT = 5000 * 1024 ** 2;

/**
 * Azure Blob Storage. The library is the container; the credentials are the name
 * of the storage account and one of its keys. `endpoint` points the module at
 * another address, an emulator or a sovereign cloud.
 *
 * Uploads and reads use SAS addresses that expire, so no byte goes through the
 * service.
 */
@Injectable()
export class AzureBlobProvider extends ObjectStoreProvider {
    public readonly name = "azure-blob";

    public readonly title = "Azure Blob Storage";

    public readonly terms: ProviderTerms = { block: "azure_blob", library: "container", file: "blob" };

    public readonly capabilities: ReadonlySet<Capability> = new Set<Capability>(["direct_upload", "signed_urls", "attachments", "batch_delete", "listing"]);

    public readonly credentialNames: readonly string[] = ["account_name", "account_key"];

    public readonly settingsSchema = z
        .object({
            endpoint: z.url({ protocol: /^https?$/ }).optional(),
            prefix: z.string().max(255).optional(),
        })
        .strict();

    public override readonly maxPageSize = 5000;

    private readonly clients = new Map<string, ContainerClient>();

    public constructor(private readonly calls: ProviderCallsService) {
        super();
    }

    /** @inheritdoc */
    public async verifyLibrary(library: LibraryContext): Promise<void> {
        const exists = await this.call(library, "get_container", null, (container) => container.exists());

        if (!exists) throw ProblemError.unprocessable("library_not_found_at_provider", "The container does not exist or the credentials cannot see it.");
    }

    /** @inheritdoc */
    public override async uploadGrant(library: LibraryContext, providerRef: string, object: NewObject, expiresAt: Date): Promise<UploadGrant> {
        if ((object.sizeBytes ?? 0) > SINGLE_PUT_LIMIT) {
            throw ProblemError.unprocessable("upload_too_large", "A single upload to this store is limited to 5000 MiB.");
        }

        const url = this.sasUrl(library, providerRef, "cw", expiresAt);

        return { protocol: "put", url, headers: { "x-ms-blob-type": "BlockBlob", "content-type": object.mediaType }, expiresAt };
    }

    /** @inheritdoc */
    public override async signedReadUrl(library: LibraryContext, providerRef: string, rendition: string, expiresAt: Date): Promise<string | null> {
        if (rendition !== "original") throw ProblemError.notFound("Rendition");

        return this.sasUrl(library, providerRef, "r", expiresAt);
    }

    /** @inheritdoc */
    protected async putObject(library: LibraryContext, key: string, body: Readable | Buffer, _sizeBytes: number | null, mediaType: string): Promise<void> {
        await this.call(library, "put_object", key, async (container) => {
            const blob = container.getBlockBlobClient(key);

            if (Buffer.isBuffer(body)) await blob.uploadData(body, { blobHTTPHeaders: { blobContentType: mediaType } });
            else await blob.uploadStream(body, 4 * 1024 * 1024, 4, { blobHTTPHeaders: { blobContentType: mediaType } });
        }, false);
    }

    /** @inheritdoc */
    protected async getObject(library: LibraryContext, key: string): Promise<ObjectContent> {
        const answer = await this.call(library, "get_object", key, async (container) => {
            try {
                return await container.getBlobClient(key).download();
            } catch (error) {
                if (AzureBlobProvider.isMissing(error)) throw ProblemError.notFound("Content");

                throw error;
            }
        });

        return {
            stream: answer.readableStreamBody instanceof Readable ? answer.readableStreamBody : Readable.from([]),
            sizeBytes: answer.contentLength ?? null,
            mediaType: answer.contentType ?? "application/octet-stream",
        };
    }

    /** @inheritdoc */
    protected async headObject(library: LibraryContext, key: string): Promise<StoredObject | null> {
        return await this.call(library, "head_object", key, async (container) => {
            try {
                const properties = await container.getBlobClient(key).getProperties();

                return { sizeBytes: properties.contentLength ?? null, mediaType: properties.contentType ?? null };
            } catch (error) {
                if (AzureBlobProvider.isMissing(error)) return null;

                throw error;
            }
        });
    }

    /** @inheritdoc */
    protected async deleteObject(library: LibraryContext, key: string): Promise<void> {
        await this.call(library, "delete_object", key, (container) => container.getBlobClient(key).deleteIfExists());
    }

    /** @inheritdoc */
    protected async listKeys(library: LibraryContext, prefix: string, cursor: string | null, limit: number): Promise<KeyPage> {
        const page = await this.call(library, "list_objects", null, async (container) => {
            const pages = container
                .listBlobsFlat({ prefix: prefix || undefined })
                .byPage({ maxPageSize: Math.min(limit, this.maxPageSize), ...(cursor ? { continuationToken: cursor } : {}) });

            return (await pages.next()).value as ListBlobsFlatSegmentResponse | undefined;
        });

        return {
            keys: (page?.segment.blobItems ?? []).map((blob) => ({ key: blob.name, sizeBytes: blob.properties.contentLength ?? null, mediaType: blob.properties.contentType ?? null })),
            next: page?.continuationToken || null,
        };
    }

    /**
     * A SAS address of a blob.
     *
     * @param library - The library.
     * @param key - The key of the blob.
     * @param permissions - The SAS permissions (`r`, `cw`…).
     * @param expiresAt - When the address stops working.
     * @returns The address.
     */
    private sasUrl(library: LibraryContext, key: string, permissions: string, expiresAt: Date): string {
        const container = this.containerOf(library);
        const credential = new StorageSharedKeyCredential(library.credentials.account_name ?? "", library.credentials.account_key ?? "");
        const query = generateBlobSASQueryParameters({
            containerName: library.externalId,
            blobName: key,
            permissions: BlobSASPermissions.parse(permissions),
            startsOn: new Date(Date.now() - 60_000),
            expiresOn: expiresAt,
        }, credential).toString();

        return `${container.getBlobClient(key).url}?${query}`;
    }

    /**
     * Runs a call with the container of the library.
     *
     * @param library - The library.
     * @param operation - What is asked.
     * @param subject - The key the call is about.
     * @param task - The call.
     * @param retry - Whether to try again on a passing failure.
     * @returns What the call returns.
     */
    private async call<T>(library: LibraryContext, operation: string, subject: string | null, task: (container: ContainerClient) => Promise<T>, retry = true): Promise<T> {
        const container = this.containerOf(library);

        return await this.calls.run({ provider: this.name, operation, library: library.externalId, subject, retry }, () => task(container));
    }

    /**
     * The container of a library, with a client built once per set of credentials.
     *
     * @param library - The library.
     * @returns The container client.
     */
    private containerOf(library: LibraryContext): ContainerClient {
        const settings = this.settingsSchema.parse(library.settings);
        const identity = HashUtils.sha256(JSON.stringify([library.externalId, settings, library.credentials]));
        let client = this.clients.get(identity);

        if (!client) {
            const account = library.credentials.account_name ?? "";
            const credential = new StorageSharedKeyCredential(account, library.credentials.account_key ?? "");
            const endpoint = settings.endpoint?.replace(/\/+$/, "") ?? `https://${account}.blob.core.windows.net`;

            client = new BlobServiceClient(endpoint, credential, { retryOptions: { maxTries: 1 } }).getContainerClient(library.externalId);
            this.clients.set(identity, client);
        }

        return client;
    }

    /**
     * Whether the store answered that the blob does not exist.
     *
     * @param error - The error.
     * @returns Whether it did.
     */
    private static isMissing(error: unknown): boolean {
        return (error as { statusCode?: number })?.statusCode === 404;
    }
}
