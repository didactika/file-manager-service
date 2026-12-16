import { Storage, type Bucket } from "@google-cloud/storage";
import { Injectable } from "@nestjs/common";
import { JWT } from "google-auth-library";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import { KeyPrefix } from "../core/key-prefix";
import { ProblemError } from "../../../shared/http/problem.error";
import HashUtils from "../../../shared/utils/hash.utils";
import { ObjectStoreProvider } from "../core/object-store.provider";
import type { KeyPage, StoredObject } from "../../../types/providers/object-store.types";
import type { ProviderCall } from "../../../types/providers/provider-calls.types";
import { ProviderCallsService } from "../core/provider-calls.service";
import type { Capability, LibraryContext, NewObject, ObjectContent, ProviderTerms, UploadGrant } from "../../../types/providers/provider.types";

/**
 * Google Cloud Storage with its own API. The library is the bucket; the
 * credential is the JSON key of a service account. `api_endpoint` points the
 * module at another address, an emulator for example.
 *
 * Uploads and reads use V4 signed addresses, so no byte goes through the service.
 * When bytes do go through it (an upload through the service, a stream of a
 * grant), the transfer is under an `IdleWatch`; every other call is given
 * up after `PROVIDER_TIMEOUT_MS`, which the client library cannot be told.
 *
 * `emulator: true` is for local emulators only: the client then never asks
 * Google for an access token, and still signs addresses with the key.
 */
@Injectable()
export class GcsProvider extends ObjectStoreProvider {
    public readonly name = "gcs";

    public readonly title = "Google Cloud Storage";

    public readonly terms: ProviderTerms = { block: "gcs", library: "bucket", file: "object" };

    public readonly capabilities: ReadonlySet<Capability> = new Set<Capability>(["direct_upload", "signed_urls", "attachments", "batch_delete", "listing"]);

    public readonly credentialNames: readonly string[] = ["service_account_json"];

    public readonly settingsSchema = z
        .object({
            project_id: z.string().min(1).max(128).optional(),
            api_endpoint: z.url({ protocol: /^https?$/ }).optional(),
            emulator: z.boolean().default(false),
            prefix: KeyPrefix.optional(),
        })
        .strict();

    private readonly clients = new Map<string, Storage>();

    public constructor(private readonly calls: ProviderCallsService) {
        super();
    }

    /** @inheritdoc */
    public async verifyLibrary(library: LibraryContext): Promise<void> {
        const [exists] = await this.call(library, "get_bucket", null, (bucket) => bucket.exists());

        if (!exists) throw ProblemError.unprocessable("library_not_found_at_provider", "The bucket does not exist or the credentials cannot see it.");
    }

    /** @inheritdoc */
    public override async uploadGrant(library: LibraryContext, providerRef: string, object: NewObject, expiresAt: Date): Promise<UploadGrant> {
        const [url] = await this.bucketOf(library).file(providerRef).getSignedUrl({ version: "v4", action: "write", expires: expiresAt, contentType: object.mediaType });

        return { protocol: "put", url, headers: { "content-type": object.mediaType }, expiresAt };
    }

    /** @inheritdoc */
    public override async signedReadUrl(library: LibraryContext, providerRef: string, rendition: string, expiresAt: Date): Promise<string | null> {
        if (rendition !== "original") throw ProblemError.notFound("Rendition");

        const [url] = await this.bucketOf(library).file(providerRef).getSignedUrl({ version: "v4", action: "read", expires: expiresAt });

        return url;
    }

    /** @inheritdoc */
    protected async putObject(library: LibraryContext, key: string, body: Readable | Buffer, _sizeBytes: number | null, mediaType: string): Promise<void> {
        if (Buffer.isBuffer(body)) {
            await this.call(library, "put_object", key, async (bucket) => {
                await bucket.file(key).save(body, { contentType: mediaType, resumable: false });
            }, { retry: false });

            return;
        }

        const watch = this.calls.idleWatch({ provider: this.name, operation: "put_object" });

        try {
            await this.call(library, "put_object", key, async (bucket, signal) => {
                await pipeline(watch.watch(body, false), bucket.file(key).createWriteStream({ contentType: mediaType, resumable: false }), { signal: watch.joined(signal) });
            }, { retry: false, timeoutMs: null });
        } finally {
            watch.stop();
        }
    }

    /** @inheritdoc */
    protected async getObject(library: LibraryContext, key: string): Promise<ObjectContent> {
        const stored = await this.headObject(library, key);

        if (!stored) throw ProblemError.notFound("Content");

        const watch = this.calls.idleWatch({ provider: this.name, operation: "get_object" });

        return { stream: watch.watch(this.bucketOf(library).file(key).createReadStream()), sizeBytes: stored.sizeBytes, mediaType: stored.mediaType ?? "application/octet-stream" };
    }

    /** @inheritdoc */
    protected async headObject(library: LibraryContext, key: string): Promise<StoredObject | null> {
        return await this.call(library, "head_object", key, async (bucket) => {
            try {
                const [metadata] = await bucket.file(key).getMetadata();

                return { sizeBytes: metadata.size === undefined ? null : Number(metadata.size), mediaType: metadata.contentType ?? null };
            } catch (error) {
                if (GcsProvider.isMissing(error)) return null;

                throw error;
            }
        });
    }

    /** @inheritdoc */
    protected async deleteObject(library: LibraryContext, key: string): Promise<void> {
        await this.call(library, "delete_object", key, (bucket) => bucket.file(key).delete({ ignoreNotFound: true }));
    }

    /** @inheritdoc */
    protected async listKeys(library: LibraryContext, prefix: string, cursor: string | null, limit: number): Promise<KeyPage> {
        const [files, next] = await this.call(library, "list_objects", null, (bucket) => bucket.getFiles({
            prefix: prefix || undefined,
            maxResults: Math.min(limit, this.maxPageSize),
            autoPaginate: false,
            ...(cursor ? { pageToken: cursor } : {}),
        }));
        const token = (next as { pageToken?: string } | null)?.pageToken ?? null;

        return {
            keys: files.map((file) => ({ key: file.name, sizeBytes: file.metadata.size === undefined ? null : Number(file.metadata.size), mediaType: file.metadata.contentType ?? null })),
            next: token,
        };
    }

    /**
     * Runs a call with the bucket of the library.
     *
     * @param library - The library.
     * @param operation - What is asked.
     * @param subject - The key the call is about.
     * @param task - The call, given the bucket and the signal of the attempt.
     * @param options - Whether to try again on a passing failure, and the time an attempt may take (null for a transfer under an idle watch).
     * @returns What the call returns.
     */
    private async call<T>(library: LibraryContext, operation: string, subject: string | null, task: (bucket: Bucket, signal: AbortSignal | undefined) => Promise<T>, options: Pick<ProviderCall, "retry" | "timeoutMs"> = {}): Promise<T> {
        const bucket = this.bucketOf(library);

        return await this.calls.run({ provider: this.name, operation, library: library.externalId, subject, ...options }, (signal) => task(bucket, signal));
    }

    /**
     * The bucket of a library, with a client built once per set of credentials.
     *
     * @param library - The library.
     * @returns The bucket.
     */
    private bucketOf(library: LibraryContext): Bucket {
        const settings = this.settingsSchema.parse(library.settings);
        const identity = HashUtils.sha256(JSON.stringify([settings, library.credentials]));
        let client = this.clients.get(identity);

        if (!client) {
            const credentials = GcsProvider.parseKey(library.credentials.service_account_json ?? "");

            const authClient = new JWT({ email: credentials.client_email, key: credentials.private_key, scopes: ["https://www.googleapis.com/auth/devstorage.full_control"] });

            if (settings.emulator) authClient.credentials = { access_token: "emulator", expiry_date: Date.now() + 365 * 86_400_000 };

            client = new Storage({
                projectId: settings.project_id ?? credentials.project_id,
                authClient,
                credentials: { client_email: credentials.client_email, private_key: credentials.private_key },
                ...(settings.api_endpoint ? { apiEndpoint: settings.api_endpoint } : {}),
                retryOptions: { autoRetry: false },
            });
            this.clients.set(identity, client);
        }

        return client.bucket(library.externalId);
    }

    /**
     * Reads the JSON key of a service account.
     *
     * @param json - The key.
     * @returns Its fields.
     * @throws ProblemError when it is not a key.
     */
    private static parseKey(json: string): { client_email: string; private_key: string; project_id?: string } {
        const invalid = ProblemError.unprocessable("credentials_invalid", "service_account_json is not the JSON key of a service account.");
        let key: { client_email?: string; private_key?: string; project_id?: string };

        try {
            key = JSON.parse(json) as typeof key;
        } catch {
            throw invalid;
        }

        if (key.client_email && key.private_key) return { client_email: key.client_email, private_key: key.private_key, project_id: key.project_id };

        throw invalid;
    }

    /**
     * Whether the store answered that the object does not exist.
     *
     * @param error - The error.
     * @returns Whether it did.
     */
    private static isMissing(error: unknown): boolean {
        return (error as { code?: number })?.code === 404;
    }
}
