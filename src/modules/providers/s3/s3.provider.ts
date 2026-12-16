import {
    DeleteObjectCommand,
    DeleteObjectsCommand,
    GetObjectCommand,
    HeadBucketCommand,
    HeadObjectCommand,
    ListObjectsV2Command,
    PutObjectCommand,
    S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Injectable } from "@nestjs/common";
import { Readable } from "node:stream";
import { z } from "zod";
import { KeyPrefix } from "../core/key-prefix";
import { ProblemError } from "../../../shared/http/problem.error";
import HashUtils from "../../../shared/utils/hash.utils";
import { ObjectStoreProvider } from "../core/object-store.provider";
import type { KeyPage, StoredObject } from "../../../types/providers/object-store.types";
import type { ProviderCall } from "../../../types/providers/provider-calls.types";
import { ProviderCallsService } from "../core/provider-calls.service";
import type { Capability, LibraryContext, NewObject, ObjectContent, ProviderTerms, ResolvedRange, UploadGrant } from "../../../types/providers/provider.types";
import ByteRanges from "../../../shared/http/byte-ranges";

const SINGLE_PUT_LIMIT = 5 * 1024 ** 3;

const DELETE_BATCH = 1000;

/**
 * Any store that speaks the S3 API: Amazon S3, MinIO, Cloudflare R2, Wasabi,
 * Backblaze B2, DigitalOcean Spaces, SeaweedFS, Google Cloud Storage in
 * interoperability mode… The library is the bucket; `endpoint` names the store
 * when it is not Amazon.
 *
 * The client uploads straight to the store with a signed `PUT` and reads with a
 * signed `GET`: no byte goes through the service. When bytes do go through it
 * (an upload through the service, a stream of a grant), the transfer is under
 * an `IdleWatch`; every other call is given up after
 * `PROVIDER_TIMEOUT_MS`.
 */
@Injectable()
export class S3Provider extends ObjectStoreProvider {
    public readonly name = "s3";

    public readonly title = "S3 and compatible object stores";

    public readonly terms: ProviderTerms = { block: "s3", library: "bucket", file: "key" };

    public readonly capabilities: ReadonlySet<Capability> = new Set<Capability>(["direct_upload", "signed_urls", "attachments", "batch_delete", "listing"]);

    public readonly credentialNames: readonly string[] = ["access_key_id", "secret_access_key"];

    public override readonly optionalCredentialNames: readonly string[] = ["session_token"];

    public readonly settingsSchema = z
        .object({
            region: z.string().min(1).max(64).default("us-east-1"),
            endpoint: z.url({ protocol: /^https?$/ }).optional(),
            force_path_style: z.boolean().default(false),
            prefix: KeyPrefix.optional(),
        })
        .strict();

    private readonly clients = new Map<string, S3Client>();

    public constructor(private readonly calls: ProviderCallsService) {
        super();
    }

    /** @inheritdoc */
    public async verifyLibrary(library: LibraryContext): Promise<void> {
        await this.call(library, "head_bucket", null, (client, abortSignal) => client.send(new HeadBucketCommand({ Bucket: library.externalId }), { abortSignal }));
    }

    /** @inheritdoc */
    public override async uploadGrant(library: LibraryContext, providerRef: string, object: NewObject, expiresAt: Date): Promise<UploadGrant> {
        if ((object.sizeBytes ?? 0) > SINGLE_PUT_LIMIT) {
            throw ProblemError.unprocessable("upload_too_large", "A single upload to this store is limited to 5 GiB.");
        }

        const seconds = Math.max(60, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
        const url = await getSignedUrl(this.clientOf(library), new PutObjectCommand({ Bucket: library.externalId, Key: providerRef, ContentType: object.mediaType }), { expiresIn: seconds });

        return { protocol: "put", url, headers: { "content-type": object.mediaType }, expiresAt };
    }

    /** @inheritdoc */
    public override async signedReadUrl(library: LibraryContext, providerRef: string, rendition: string, expiresAt: Date): Promise<string | null> {
        if (rendition !== "original") throw ProblemError.notFound("Rendition");

        const seconds = Math.max(30, Math.floor((expiresAt.getTime() - Date.now()) / 1000));

        return await getSignedUrl(this.clientOf(library), new GetObjectCommand({ Bucket: library.externalId, Key: providerRef }), { expiresIn: seconds });
    }

    /** @inheritdoc */
    protected async putObject(library: LibraryContext, key: string, body: Readable | Buffer, sizeBytes: number | null, mediaType: string): Promise<void> {
        const watch = Buffer.isBuffer(body) ? null : this.calls.idleWatch({ provider: this.name, operation: "put_object" });

        try {
            await this.call(library, "put_object", key, (client, abortSignal) => client.send(new PutObjectCommand({
                Bucket: library.externalId,
                Key: key,
                Body: watch && !Buffer.isBuffer(body) ? watch.watch(body, false) : body,
                ContentType: mediaType,
                ...(sizeBytes !== null ? { ContentLength: sizeBytes } : {}),
            }), { abortSignal: watch ? watch.joined(abortSignal) : abortSignal }), { retry: false, timeoutMs: watch ? null : undefined });
        } finally {
            watch?.stop();
        }
    }

    /** @inheritdoc */
    protected async getObject(library: LibraryContext, key: string, range?: ResolvedRange): Promise<ObjectContent> {
        const watch = this.calls.idleWatch({ provider: this.name, operation: "get_object" });
        const answer = await this.call(library, "get_object", key, (client, abortSignal) => client.send(new GetObjectCommand({ Bucket: library.externalId, Key: key, ...(range ? { Range: ByteRanges.header(range) } : {}) }), { abortSignal: watch.joined(abortSignal) }).catch((error: unknown) => {
            if (S3Provider.isMissing(error)) throw ProblemError.notFound("Content");

            throw error;
        }), { timeoutMs: null }).catch((error: unknown) => {
            watch.stop();

            throw error;
        });

        return {
            stream: watch.watch(answer.Body instanceof Readable ? answer.Body : Readable.from(answer.Body as AsyncIterable<Uint8Array>)),
            sizeBytes: answer.ContentLength ?? null,
            mediaType: answer.ContentType ?? "application/octet-stream",
            ...(range && answer.ContentRange ? { range: ByteRanges.readContentRange(answer.ContentRange) ?? undefined } : {}),
        };
    }

    /** @inheritdoc */
    protected async headObject(library: LibraryContext, key: string): Promise<StoredObject | null> {
        return await this.call(library, "head_object", key, async (client, abortSignal) => {
            try {
                const head = await client.send(new HeadObjectCommand({ Bucket: library.externalId, Key: key }), { abortSignal });

                return { sizeBytes: head.ContentLength ?? null, mediaType: head.ContentType ?? null };
            } catch (error) {
                if (S3Provider.isMissing(error)) return null;

                throw error;
            }
        });
    }

    /** @inheritdoc */
    protected async deleteObject(library: LibraryContext, key: string): Promise<void> {
        await this.call(library, "delete_object", key, (client, abortSignal) => client.send(new DeleteObjectCommand({ Bucket: library.externalId, Key: key }), { abortSignal }));
    }

    /** @inheritdoc */
    protected override async deleteObjects(library: LibraryContext, keys: readonly string[]): Promise<void> {
        for (let start = 0; start < keys.length; start += DELETE_BATCH) {
            const batch = keys.slice(start, start + DELETE_BATCH);

            await this.call(library, "delete_objects", null, (client, abortSignal) => client.send(new DeleteObjectsCommand({
                Bucket: library.externalId,
                Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
            }), { abortSignal }));
        }
    }

    /** @inheritdoc */
    protected async listKeys(library: LibraryContext, prefix: string, cursor: string | null, limit: number): Promise<KeyPage> {
        const page = await this.call(library, "list_objects", null, (client, abortSignal) => client.send(new ListObjectsV2Command({
            Bucket: library.externalId,
            Prefix: prefix || undefined,
            MaxKeys: Math.min(limit, this.maxPageSize),
            ...(cursor ? { ContinuationToken: cursor } : {}),
        }), { abortSignal }));

        return {
            keys: (page.Contents ?? []).filter((one) => one.Key).map((one) => ({ key: one.Key!, sizeBytes: one.Size ?? null })),
            next: page.IsTruncated ? page.NextContinuationToken ?? null : null,
        };
    }

    /**
     * Runs a call with the client of the library.
     *
     * @param library - The library.
     * @param operation - What is asked.
     * @param subject - The key the call is about.
     * @param task - The call, given the client and the signal of the attempt.
     * @param options - Whether to try again on a passing failure, and the time an attempt may take (null for a transfer under an idle watch).
     * @returns What the call returns.
     */
    private async call<T>(library: LibraryContext, operation: string, subject: string | null, task: (client: S3Client, abortSignal: AbortSignal | undefined) => Promise<T>, options: Pick<ProviderCall, "retry" | "timeoutMs"> = {}): Promise<T> {
        const client = this.clientOf(library);

        return await this.calls.run({ provider: this.name, operation, library: library.externalId, subject, ...options }, (signal) => task(client, signal));
    }

    /**
     * The client of a library, built once per set of credentials.
     *
     * @param library - The library.
     * @returns The client.
     */
    private clientOf(library: LibraryContext): S3Client {
        const settings = this.settingsSchema.parse(library.settings);
        const identity = HashUtils.sha256(JSON.stringify([library.externalId, settings, library.credentials]));
        let client = this.clients.get(identity);

        if (!client) {
            client = new S3Client({
                region: settings.region,
                endpoint: settings.endpoint,
                forcePathStyle: settings.force_path_style,
                maxAttempts: 1,
                requestChecksumCalculation: "WHEN_REQUIRED",
                responseChecksumValidation: "WHEN_REQUIRED",
                credentials: {
                    accessKeyId: library.credentials.access_key_id ?? "",
                    secretAccessKey: library.credentials.secret_access_key ?? "",
                    ...(library.credentials.session_token ? { sessionToken: library.credentials.session_token } : {}),
                },
            });
            this.clients.set(identity, client);
        }

        return client;
    }

    /**
     * Whether the store answered that the object does not exist.
     *
     * @param error - The error.
     * @returns Whether it did.
     */
    private static isMissing(error: unknown): boolean {
        const record = error as { name?: string; $metadata?: { httpStatusCode?: number } };

        return record?.name === "NoSuchKey" || record?.name === "NotFound" || record?.$metadata?.httpStatusCode === 404;
    }
}
