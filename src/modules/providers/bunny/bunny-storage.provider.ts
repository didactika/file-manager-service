import { Injectable } from "@nestjs/common";
import { Readable } from "node:stream";
import { z } from "zod";
import { KeyPrefix } from "../core/key-prefix";
import { ProblemError } from "../../../shared/http/problem.error";
import MediaTypes from "../core/media-types";
import { ObjectStoreProvider } from "../core/object-store.provider";
import type { KeyPage, ListedKey, StoredObject } from "../../../types/providers/object-store.types";
import { ProviderCallsService } from "../core/provider-calls.service";
import BunnyToken from "./bunny-token";
import type { Capability, LibraryContext, ObjectContent, ProviderTerms, ResolvedRange } from "../../../types/providers/provider.types";
import ByteRanges from "../../../shared/http/byte-ranges";
import type { StorageEntry } from "../../../types/providers/bunny-storage.types";

/**
 * Bunny Storage. The library is the storage zone; the credential is its
 * password. `storage_endpoint` is the address of the region of the zone.
 *
 * The store cannot sign an upload, so uploads go through the service. Reads are
 * signed addresses of the pull zone of the storage zone when `pull_zone_url` and
 * the `token_key` credential are set, and go through the service otherwise.
 */
@Injectable()
export class BunnyStorageProvider extends ObjectStoreProvider {
    public readonly name = "bunny-storage";

    public readonly title = "Bunny Storage";

    public readonly terms: ProviderTerms = { block: "bunny_storage", library: "storage_zone", file: "path" };

    public readonly capabilities: ReadonlySet<Capability> = new Set<Capability>(["signed_urls", "attachments", "listing"]);

    public readonly credentialNames: readonly string[] = ["password"];

    public override readonly optionalCredentialNames: readonly string[] = ["token_key"];

    public readonly settingsSchema = z
        .object({
            storage_endpoint: z.url({ protocol: /^https?$/ }).default("https://storage.bunnycdn.com"),
            pull_zone_url: z.url({ protocol: /^https?$/ }).optional(),
            prefix: KeyPrefix.optional(),
        })
        .strict();

    public constructor(private readonly calls: ProviderCallsService) {
        super();
    }

    /** @inheritdoc */
    public override capabilitiesOf(settings: Readonly<Record<string, unknown>>, credentialNames: ReadonlySet<string>): ReadonlySet<Capability> {
        if (credentialNames.has("token_key") && typeof settings.pull_zone_url === "string") return this.capabilities;

        return new Set([...this.capabilities].filter((capability) => capability !== "signed_urls"));
    }

    /** @inheritdoc */
    public async verifyLibrary(library: LibraryContext): Promise<void> {
        await this.request(library, "list_objects", null, "", { method: "GET" });
    }

    /** @inheritdoc */
    public override async signedReadUrl(library: LibraryContext, providerRef: string, rendition: string, expiresAt: Date): Promise<string | null> {
        if (rendition !== "original") throw ProblemError.notFound("Rendition");

        const settings = this.settingsSchema.parse(library.settings);
        const key = library.credentials.token_key;

        if (!settings.pull_zone_url || !key) return null;

        return BunnyToken.sign(settings.pull_zone_url, `/${providerRef.split("/").map(encodeURIComponent).join("/")}`, key, expiresAt);
    }

    /** @inheritdoc */
    protected async putObject(library: LibraryContext, key: string, body: Readable | Buffer, sizeBytes: number | null, mediaType: string): Promise<void> {
        await this.request(library, "put_object", key, key, {
            method: "PUT",
            headers: { "content-type": mediaType, ...(sizeBytes !== null ? { "content-length": String(sizeBytes) } : {}) },
            body: Buffer.isBuffer(body) ? body : (Readable.toWeb(body) as ReadableStream),
            duplex: "half",
            timeoutMs: null,
        } as RequestInit, false);
    }

    /** @inheritdoc */
    protected async getObject(library: LibraryContext, key: string, range?: ResolvedRange): Promise<ObjectContent> {
        const response = await this.request(library, "get_object", key, key, { method: "GET", headers: range ? { range: ByteRanges.header(range) } : {}, timeoutMs: null, accept: [404] } as RequestInit);

        if (response.status === 404 || !response.body) throw ProblemError.notFound("Content");

        const length = response.headers.get("content-length");
        const sent = response.status === 206 ? ByteRanges.readContentRange(response.headers.get("content-range")) : null;

        return { stream: Readable.fromWeb(response.body as never), sizeBytes: length ? Number(length) : null, mediaType: MediaTypes.fromName(key), ...(sent ? { range: sent } : {}) };
    }

    /** @inheritdoc */
    protected async headObject(library: LibraryContext, key: string): Promise<StoredObject | null> {
        const slash = key.lastIndexOf("/");
        const folder = slash < 0 ? "" : key.slice(0, slash);
        const name = key.slice(slash + 1);
        const entry = (await this.entries(library, folder)).find((one) => !one.IsDirectory && one.ObjectName === name);

        return entry ? { sizeBytes: entry.Length, mediaType: MediaTypes.fromName(name), sha256: entry.Checksum?.toLowerCase() ?? null } : null;
    }

    /** @inheritdoc */
    protected async deleteObject(library: LibraryContext, key: string): Promise<void> {
        await this.request(library, "delete_object", key, key, { method: "DELETE", accept: [404] } as RequestInit);
    }

    /** @inheritdoc */
    protected async listKeys(library: LibraryContext, prefix: string, cursor: string | null, limit: number): Promise<KeyPage> {
        const keys: ListedKey[] = [];
        const pending = [prefix.replace(/\/+$/, "")];

        while (pending.length > 0) {
            const folder = pending.shift()!;

            for (const entry of await this.entries(library, folder)) {
                const key = folder ? `${folder}/${entry.ObjectName}` : entry.ObjectName;

                if (entry.IsDirectory) pending.push(key);
                else if (cursor === null || key > cursor) keys.push({ key, sizeBytes: entry.Length, mediaType: MediaTypes.fromName(entry.ObjectName) });
            }
        }

        keys.sort((one, other) => (one.key < other.key ? -1 : 1));

        const page = keys.slice(0, limit);

        return { keys: page, next: keys.length > limit ? page[page.length - 1]!.key : null };
    }

    /**
     * The entries directly inside a folder of the zone.
     *
     * @param library - The library.
     * @param folder - The folder.
     * @returns The entries.
     */
    private async entries(library: LibraryContext, folder: string): Promise<StorageEntry[]> {
        const response = await this.request(library, "list_objects", folder || null, folder ? `${folder}/` : "", { method: "GET", accept: [404] } as RequestInit);

        if (response.status === 404) return [];

        return (await response.json()) as StorageEntry[];
    }

    /**
     * An HTTP call to the storage API with the password of the zone. It asks
     * for the identity encoding: a compressed answer announces its compressed
     * size, which would be taken for the size of the file.
     *
     * @param library - The library.
     * @param operation - What is asked.
     * @param subject - The key the call is about.
     * @param key - The key, relative to the zone.
     * @param init - The request.
     * @param retry - Whether to try again on a passing failure.
     * @returns The response.
     */
    private async request(library: LibraryContext, operation: string, subject: string | null, key: string, init: RequestInit, retry = true): Promise<Response> {
        const settings = this.settingsSchema.parse(library.settings);
        const path = [library.externalId, ...key.split("/")].map((part, index, all) => (part === "" && index === all.length - 1 ? "" : encodeURIComponent(part))).join("/");
        const url = `${settings.storage_endpoint.replace(/\/+$/, "")}/${path}`;

        return await this.calls.fetch({ provider: this.name, operation, library: library.externalId, subject, retry }, url, {
            ...init,
            headers: { "accept-encoding": "identity", ...(init.headers as Record<string, string> | undefined), accesskey: library.credentials.password ?? "", accept: "application/json" },
        });
    }
}
