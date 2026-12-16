import { Readable } from "node:stream";
import ByteRanges from "../../../shared/http/byte-ranges";
import { ProblemError } from "../../../shared/http/problem.error";
import HashUtils from "../../../shared/utils/hash.utils";
import MediaTypes from "./media-types";
import { StorageProvider } from "./storage-provider";
import type {
    AttachmentContent,
    ByteRangeRequest,
    LibraryContext,
    ListedPage,
    NewObject,
    ObjectContent,
    ObjectState,
    ReservedObject,
    ResolvedRange,
} from "../../../types/providers/provider.types";
import type { KeyPage, StoredObject } from "../../../types/providers/object-store.types";

const FILES = "files/";

const ADOPTED = ".file-manager/attachments/";

/**
 * A provider that is a store of objects under keys: a disk, S3 and its
 * compatibles, Google Cloud Storage, Azure Blob Storage, WebDAV, Bunny Storage.
 *
 * Files and attachments are laid out the same way in all of them, under the
 * optional `prefix` of the library:
 *
 * - `files/<uuid>/content`: the content of a file created by the service.
 * - `files/<uuid>/attachments/<kind>/<key>`: its attachments.
 * - `.file-manager/attachments/<fingerprint>/<kind>/<key>`: the attachments of a
 *   file that was adopted from the store, whose key the service did not choose.
 *
 * A module implements five primitives on keys; this class does the rest.
 */
export abstract class ObjectStoreProvider extends StorageProvider {
    /**
     * Writes an object.
     *
     * @param library - The library.
     * @param key - The full key.
     * @param body - The content.
     * @param sizeBytes - Its size, when known.
     * @param mediaType - Its media type.
     */
    protected abstract putObject(library: LibraryContext, key: string, body: Readable | Buffer, sizeBytes: number | null, mediaType: string): Promise<void>;

    /**
     * Reads an object, or one range of it. A module that reads the range says
     * so with `range` in the answer; one that cannot answers the whole object.
     *
     * @param library - The library.
     * @param key - The full key.
     * @param range - The positions to read, within the size of the object.
     * @returns The content.
     * @throws ProblemError 404 when the object does not exist.
     */
    protected abstract getObject(library: LibraryContext, key: string, range?: ResolvedRange): Promise<ObjectContent>;

    /**
     * Reads what the store says about an object.
     *
     * @param library - The library.
     * @param key - The full key.
     * @returns The object, or null when it does not exist.
     */
    protected abstract headObject(library: LibraryContext, key: string): Promise<StoredObject | null>;

    /**
     * Deletes an object; deleting what is not there is not an error.
     *
     * @param library - The library.
     * @param key - The full key.
     */
    protected abstract deleteObject(library: LibraryContext, key: string): Promise<void>;

    /**
     * Lists one page of keys under a prefix, in a stable order.
     *
     * @param library - The library.
     * @param prefix - The full prefix.
     * @param cursor - Where the page starts; null for the first one.
     * @param limit - How many keys at most.
     * @returns The page.
     */
    protected abstract listKeys(library: LibraryContext, prefix: string, cursor: string | null, limit: number): Promise<KeyPage>;

    /**
     * Deletes several objects; by default one by one.
     *
     * @param library - The library.
     * @param keys - The full keys.
     */
    protected async deleteObjects(library: LibraryContext, keys: readonly string[]): Promise<void> {
        for (const key of keys) await this.deleteObject(library, key);
    }

    /** @inheritdoc */
    public async reserve(library: LibraryContext, object: NewObject): Promise<ReservedObject> {
        return { providerRef: `${this.prefixOf(library)}${FILES}${object.uuid}/content` };
    }

    /** @inheritdoc */
    public async write(library: LibraryContext, providerRef: string, content: Readable, sizeBytes: number | null, mediaType: string): Promise<void> {
        await this.putObject(library, providerRef, content, sizeBytes, mediaType);
    }

    /** @inheritdoc */
    public async stat(library: LibraryContext, providerRef: string): Promise<ObjectState | null> {
        const stored = await this.headObject(library, providerRef);

        if (!stored) return null;

        return { ready: true, sizeBytes: stored.sizeBytes, mediaType: stored.mediaType ?? undefined, sha256: stored.sha256 ?? null };
    }

    /**
     * Reads the content of a file, or one range of it: the range is placed
     * within the size the store tells, and refused with 416 when it covers no
     * byte of it.
     *
     * @param library - The library.
     * @param providerRef - Where the provider keeps the file.
     * @param rendition - The rendition to read; an object store keeps only the original.
     * @param range - The range of bytes asked for.
     * @returns The content.
     * @throws ProblemError 404 when the content or the rendition does not exist, 416 when the range covers none of it.
     */
    public async read(library: LibraryContext, providerRef: string, rendition: string, range?: ByteRangeRequest): Promise<ObjectContent> {
        if (rendition !== "original") throw ProblemError.notFound("Rendition");
        if (!range) return await this.getObject(library, providerRef);

        const stored = await this.headObject(library, providerRef);

        if (!stored) throw ProblemError.notFound("Content");
        if (stored.sizeBytes === null) return await this.getObject(library, providerRef);

        const placed = ByteRanges.resolve(range, stored.sizeBytes);

        if (!placed) throw ProblemError.rangeNotSatisfiable(stored.sizeBytes);

        const content = await this.getObject(library, providerRef, placed);

        return content.range ? { ...content, range: { ...content.range, total: content.range.total ?? stored.sizeBytes } } : content;
    }

    /** @inheritdoc */
    public async remove(library: LibraryContext, providerRef: string): Promise<void> {
        await this.removeMany(library, [providerRef]);
    }

    /** @inheritdoc */
    public override async removeMany(library: LibraryContext, providerRefs: readonly string[]): Promise<void> {
        const keys = [...providerRefs];

        for (const providerRef of providerRefs) {
            const base = this.attachmentsBase(library, providerRef);
            let cursor: string | null = null;

            do {
                const page: KeyPage = await this.listKeys(library, base, cursor, this.maxPageSize);

                keys.push(...page.keys.map((one) => one.key));
                cursor = page.next;
            } while (cursor);
        }

        await this.deleteObjects(library, keys);
    }

    /** @inheritdoc */
    public override async putAttachment(library: LibraryContext, fileRef: string, attachment: AttachmentContent): Promise<string> {
        const key = `${this.attachmentsBase(library, fileRef)}${ObjectStoreProvider.segment(attachment.kind)}/${ObjectStoreProvider.segment(attachment.key)}`;

        await this.putObject(library, key, attachment.content, attachment.content.length, attachment.mediaType);

        return key;
    }

    /** @inheritdoc */
    public override async readAttachment(library: LibraryContext, _fileRef: string, attachmentRef: string): Promise<Buffer> {
        const content = await this.getObject(library, attachmentRef);
        const chunks: Buffer[] = [];

        for await (const chunk of content.stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));

        return Buffer.concat(chunks);
    }

    /** @inheritdoc */
    public override async removeAttachment(library: LibraryContext, _fileRef: string, attachmentRef: string): Promise<void> {
        await this.deleteObject(library, attachmentRef);
    }

    /** @inheritdoc */
    public override async list(library: LibraryContext, cursor: string | null, pageSize: number): Promise<ListedPage> {
        const prefix = this.prefixOf(library);
        const page = await this.listKeys(library, prefix, cursor, pageSize);
        const items = page.keys
            .filter((one) => this.isContent(prefix, one.key))
            .map((one) => {
                const relative = one.key.slice(prefix.length);
                const ours = relative.startsWith(FILES);
                const slash = relative.lastIndexOf("/");
                const name = ours ? relative.split("/")[1] ?? relative : relative.slice(slash + 1);
                const folder = ours || slash < 0 ? null : relative.slice(0, slash);
                const mediaType = one.mediaType ?? MediaTypes.fromName(name);

                return {
                    providerRef: one.key,
                    name,
                    folder,
                    mediaType,
                    sizeBytes: one.sizeBytes,
                    state: { ready: true, sizeBytes: one.sizeBytes, mediaType },
                    attachments: [],
                };
            });

        return { items, next: page.next };
    }

    /**
     * The prefix of a library, ending in `/` when there is one.
     *
     * @param library - The library.
     * @returns The prefix.
     */
    protected prefixOf(library: LibraryContext): string {
        const prefix = typeof library.settings.prefix === "string" ? library.settings.prefix.replace(/^\/+|\/+$/g, "") : "";

        return prefix ? `${prefix}/` : "";
    }

    /**
     * Where the attachments of a file live.
     *
     * @param library - The library.
     * @param fileRef - The key of the file.
     * @returns The prefix of its attachments.
     */
    protected attachmentsBase(library: LibraryContext, fileRef: string): string {
        const prefix = this.prefixOf(library);
        const relative = fileRef.startsWith(prefix) ? fileRef.slice(prefix.length) : fileRef;
        const ours = /^files\/([0-9a-f-]{36})\/content$/.exec(relative);

        return ours ? `${prefix}${FILES}${ours[1]}/attachments/` : `${prefix}${ADOPTED}${HashUtils.sha256(fileRef).slice(0, 32)}/`;
    }

    /**
     * Whether a key is the content of a file and not an attachment or a mark.
     *
     * @param prefix - The prefix of the library.
     * @param key - The key.
     * @returns Whether it is.
     */
    private isContent(prefix: string, key: string): boolean {
        const relative = key.slice(prefix.length);

        if (relative.startsWith(".file-manager/") || relative.endsWith("/")) return false;
        if (relative.startsWith(FILES)) return /^files\/[0-9a-f-]{36}\/content$/.test(relative);

        return true;
    }

    /**
     * A key segment without slashes or dots that would climb.
     *
     * @param value - The value.
     * @returns The segment.
     */
    private static segment(value: string): string {
        return encodeURIComponent(value).replaceAll(".", "%2E");
    }

    /**
     * Collects a stream into a buffer.
     *
     * @param stream - The stream.
     * @returns The content.
     */
    protected static async collect(stream: Readable): Promise<Buffer> {
        const chunks: Buffer[] = [];

        for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));

        return Buffer.concat(chunks);
    }

    /**
     * A body as a stream, whatever it is.
     *
     * @param body - A buffer or a stream.
     * @returns The stream.
     */
    protected static streamOf(body: Readable | Buffer): Readable {
        return Buffer.isBuffer(body) ? Readable.from([body]) : body;
    }
}
