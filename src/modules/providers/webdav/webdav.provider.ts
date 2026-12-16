import { Injectable } from "@nestjs/common";
import { Readable } from "node:stream";
import { z } from "zod";
import { KeyPrefix } from "../core/key-prefix";
import { ProblemError } from "../../../shared/http/problem.error";
import MediaTypes from "../core/media-types";
import { ObjectStoreProvider } from "../core/object-store.provider";
import type { KeyPage, ListedKey, StoredObject } from "../../../types/providers/object-store.types";
import { ProviderCallsService } from "../core/provider-calls.service";
import type { Capability, LibraryContext, ObjectContent, ProviderTerms, ResolvedRange } from "../../../types/providers/provider.types";
import ByteRanges from "../../../shared/http/byte-ranges";

/**
 * Any WebDAV server: Nextcloud, ownCloud, Apache, nginx, rclone… The library is
 * a folder under `base_url`; the credentials are a user and its password, or an
 * application password.
 *
 * WebDAV cannot sign an address, so the content goes through the service.
 */
@Injectable()
export class WebdavProvider extends ObjectStoreProvider {
    public readonly name = "webdav";

    public readonly title = "WebDAV";

    public readonly terms: ProviderTerms = { block: "webdav", library: "base_path", file: "path" };

    public readonly capabilities: ReadonlySet<Capability> = new Set<Capability>(["attachments", "listing"]);

    public readonly credentialNames: readonly string[] = ["username", "password"];

    public readonly settingsSchema = z
        .object({
            base_url: z.url({ protocol: /^https?$/ }),
            prefix: KeyPrefix.optional(),
        })
        .strict();

    public constructor(private readonly calls: ProviderCallsService) {
        super();
    }

    /** @inheritdoc */
    public async verifyLibrary(library: LibraryContext): Promise<void> {
        await this.ensureCollections(library, "");
        await this.request(library, "propfind", null, "", { method: "PROPFIND", headers: { depth: "0" } });
    }

    /** @inheritdoc */
    protected async putObject(library: LibraryContext, key: string, body: Readable | Buffer, sizeBytes: number | null, mediaType: string): Promise<void> {
        await this.ensureCollections(library, key.slice(0, Math.max(0, key.lastIndexOf("/"))));
        await this.request(library, "put_object", key, key, {
            method: "PUT",
            headers: { "content-type": mediaType, ...(sizeBytes !== null ? { "content-length": String(sizeBytes) } : {}) },
            body: Buffer.isBuffer(body) ? body : (Readable.toWeb(body) as ReadableStream),
            duplex: "half",
            timeoutMs: null,
        } as RequestInit & { timeoutMs: null }, false);
    }

    /** @inheritdoc */
    protected async getObject(library: LibraryContext, key: string, range?: ResolvedRange): Promise<ObjectContent> {
        const response = await this.request(library, "get_object", key, key, { method: "GET", headers: range ? { range: ByteRanges.header(range) } : {}, timeoutMs: null, accept: [404] } as RequestInit);

        if (response.status === 404 || !response.body) throw ProblemError.notFound("Content");

        const length = response.headers.get("content-length");
        const sent = response.status === 206 ? ByteRanges.readContentRange(response.headers.get("content-range")) : null;

        return {
            stream: Readable.fromWeb(response.body as never),
            sizeBytes: length ? Number(length) : null,
            mediaType: response.headers.get("content-type") ?? MediaTypes.fromName(key),
            ...(sent ? { range: sent } : {}),
        };
    }

    /** @inheritdoc */
    protected async headObject(library: LibraryContext, key: string): Promise<StoredObject | null> {
        const response = await this.request(library, "head_object", key, key, { method: "HEAD", accept: [404] } as RequestInit);

        if (response.status === 404) return null;

        const length = response.headers.get("content-length");

        return { sizeBytes: length ? Number(length) : null, mediaType: response.headers.get("content-type") };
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

            for (const entry of await this.propfind(library, folder)) {
                if (entry.collection) pending.push(entry.key);
                else if (cursor === null || entry.key > cursor) keys.push({ key: entry.key, sizeBytes: entry.size, mediaType: entry.mediaType });
            }
        }

        keys.sort((one, other) => (one.key < other.key ? -1 : 1));

        const page = keys.slice(0, limit);

        return { keys: page, next: keys.length > limit ? page[page.length - 1]!.key : null };
    }

    /**
     * The entries directly inside a folder.
     *
     * @param library - The library.
     * @param folder - The folder, relative to the library.
     * @returns Its entries, with keys relative to the library.
     */
    private async propfind(library: LibraryContext, folder: string): Promise<{ key: string; collection: boolean; size: number | null; mediaType: string | null }[]> {
        const response = await this.request(library, "list_objects", folder || null, folder ? `${folder}/` : "", {
            method: "PROPFIND",
            headers: { depth: "1", "content-type": "application/xml" },
            body: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/><d:getcontenttype/></d:prop></d:propfind>',
            accept: [404],
        } as RequestInit);

        if (response.status === 404) return [];

        const base = new URL(this.urlOf(library, folder ? `${folder}/` : "")).pathname;
        const root = new URL(this.urlOf(library, "")).pathname;
        const xml = await response.text();

        return [...xml.matchAll(/<(?:\w+:)?response\b[\s\S]*?<\/(?:\w+:)?response>/g)]
            .map(([block]) => {
                const href = decodeURIComponent(/<(?:\w+:)?href>([^<]*)<\/(?:\w+:)?href>/.exec(block)?.[1] ?? "");
                const path = href.startsWith("http") ? new URL(href).pathname : href;
                const size = /<(?:\w+:)?getcontentlength>(\d+)</.exec(block)?.[1];

                return {
                    path,
                    key: decodeURIComponent(path).slice(decodeURIComponent(root).length).replace(/\/+$/, ""),
                    collection: /<(?:\w+:)?collection[\s/>]/.test(block),
                    size: size ? Number(size) : null,
                    mediaType: /<(?:\w+:)?getcontenttype>([^<]*)</.exec(block)?.[1] ?? null,
                };
            })
            .filter((entry) => decodeURIComponent(entry.path).replace(/\/+$/, "") !== decodeURIComponent(base).replace(/\/+$/, ""))
            .map(({ key, collection, size, mediaType }) => ({ key, collection, size, mediaType }));
    }

    /**
     * Creates the folders of a path that do not exist yet.
     *
     * @param library - The library.
     * @param folder - The folder, relative to the library.
     */
    private async ensureCollections(library: LibraryContext, folder: string): Promise<void> {
        const parts = folder.split("/").filter(Boolean);
        const levels = ["", ...parts.map((_, index) => parts.slice(0, index + 1).join("/"))];

        for (const level of levels) {
            await this.request(library, "make_collection", level || null, `${level}/`.replace(/^\//, ""), { method: "MKCOL", accept: [405, 409] } as RequestInit);
        }
    }

    /**
     * An HTTP call to the server with the credentials of the library. It asks
     * for the identity encoding: a compressed answer announces its compressed
     * size, which would be taken for the size of the file.
     *
     * @param library - The library.
     * @param operation - What is asked.
     * @param subject - The key the call is about.
     * @param key - The key, relative to the library.
     * @param init - The request.
     * @param retry - Whether to try again on a passing failure.
     * @returns The response.
     */
    private async request(library: LibraryContext, operation: string, subject: string | null, key: string, init: RequestInit & { accept?: number[]; timeoutMs?: number | null }, retry = true): Promise<Response> {
        const authorization = `Basic ${Buffer.from(`${library.credentials.username ?? ""}:${library.credentials.password ?? ""}`).toString("base64")}`;

        return await this.calls.fetch({ provider: this.name, operation, library: library.externalId, subject, retry }, this.urlOf(library, key), {
            ...init,
            headers: { "accept-encoding": "identity", ...(init.headers as Record<string, string> | undefined), authorization },
        });
    }

    /**
     * The address of a key.
     *
     * @param library - The library.
     * @param key - The key, relative to the library.
     * @returns The address.
     */
    private urlOf(library: LibraryContext, key: string): string {
        const settings = this.settingsSchema.parse(library.settings);
        const base = settings.base_url.replace(/\/+$/, "");
        const path = [library.externalId, ...key.split("/")].map((part, index, all) => (part === "" && index === all.length - 1 ? "" : encodeURIComponent(part))).join("/");

        return `${base}/${path}`;
    }
}
