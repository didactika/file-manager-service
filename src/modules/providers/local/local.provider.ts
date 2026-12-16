import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import { z } from "zod";
import { KeyPrefix } from "../core/key-prefix";
import { ProblemError } from "../../../shared/http/problem.error";
import MediaTypes from "../core/media-types";
import { ObjectStoreProvider } from "../core/object-store.provider";
import type { KeyPage, ListedKey, StoredObject } from "../../../types/providers/object-store.types";
import { ProviderCallsService } from "../core/provider-calls.service";
import type { Capability, LibraryContext, ObjectContent, ProviderTerms, ResolvedRange } from "../../../types/providers/provider.types";

/**
 * Files on a disk of the service, one directory per library under
 * `LOCAL_STORAGE_ROOT`.
 *
 * The reference module: it shows that the core does not depend on any cloud,
 * serves tests and isolated installations, and needs no credential. Its content
 * goes through the service, both ways, since a disk cannot sign an address.
 */
@Injectable()
export class LocalProvider extends ObjectStoreProvider {
    public readonly name = "local";

    public readonly title = "Local disk";

    public readonly terms: ProviderTerms = { block: "local", library: "directory", file: "path" };

    public readonly capabilities: ReadonlySet<Capability> = new Set<Capability>(["attachments", "batch_delete", "listing"]);

    public readonly credentialNames: readonly string[] = [];

    public readonly settingsSchema = z.object({ prefix: KeyPrefix.optional() }).strict();

    public constructor(
        private readonly config: ConfigService,
        private readonly calls: ProviderCallsService,
    ) {
        super();
    }

    /** @inheritdoc */
    public async verifyLibrary(library: LibraryContext): Promise<void> {
        await mkdir(this.directoryOf(library), { recursive: true });
    }

    /** @inheritdoc */
    protected async putObject(library: LibraryContext, key: string, body: Readable | Buffer, _sizeBytes: number | null, _mediaType: string): Promise<void> {
        const target = this.pathOf(library, key);
        const partial = `${target}.partial-${process.pid}-${Date.now()}`;

        await this.calls.run({ provider: this.name, operation: "put_object", library: library.externalId, subject: key, retry: false, timeoutMs: null }, async () => {
            await mkdir(path.dirname(target), { recursive: true });

            try {
                await pipeline(ObjectStoreProvider.streamOf(body), createWriteStream(partial));
                await rename(partial, target);
            } catch (error) {
                await rm(partial, { force: true });

                throw error;
            }
        });
    }

    /** @inheritdoc */
    protected async getObject(library: LibraryContext, key: string, range?: ResolvedRange): Promise<ObjectContent> {
        const stored = await this.headObject(library, key);

        if (!stored) throw ProblemError.notFound("Content");

        const mediaType = stored.mediaType ?? "application/octet-stream";

        if (range) return { stream: createReadStream(this.pathOf(library, key), { start: range.start, end: range.end }), sizeBytes: range.end - range.start + 1, mediaType, range: { ...range, total: stored.sizeBytes } };

        return { stream: createReadStream(this.pathOf(library, key)), sizeBytes: stored.sizeBytes, mediaType };
    }

    /** @inheritdoc */
    protected async headObject(library: LibraryContext, key: string): Promise<StoredObject | null> {
        const found = await stat(this.pathOf(library, key)).catch(() => null);

        return found?.isFile() ? { sizeBytes: found.size, mediaType: MediaTypes.fromName(key) } : null;
    }

    /** @inheritdoc */
    protected async deleteObject(library: LibraryContext, key: string): Promise<void> {
        await rm(this.pathOf(library, key), { force: true });
    }

    /** @inheritdoc */
    protected async listKeys(library: LibraryContext, prefix: string, cursor: string | null, limit: number): Promise<KeyPage> {
        const root = this.directoryOf(library);
        const start = path.join(root, ...prefix.split("/").filter(Boolean));
        const keys: ListedKey[] = [];

        for await (const file of LocalProvider.walk(start)) {
            const key = path.relative(root, file).split(path.sep).join("/");

            if (key.includes(".partial-") || (cursor !== null && key <= cursor)) continue;

            const found = await stat(file).catch(() => null);

            keys.push({ key, sizeBytes: found?.size ?? null, mediaType: MediaTypes.fromName(key) });
        }

        keys.sort((one, other) => (one.key < other.key ? -1 : 1));

        const page = keys.slice(0, limit);

        return { keys: page, next: keys.length > limit ? page[page.length - 1]!.key : null };
    }

    /**
     * The directory of a library.
     *
     * @param library - The library.
     * @returns Its absolute path.
     * @throws ProblemError when the identifier of the library is not a plain name.
     */
    private directoryOf(library: LibraryContext): string {
        if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(library.externalId) || library.externalId.includes("..")) {
            throw ProblemError.invalid("local.directory must be a plain directory name.");
        }

        return path.resolve(this.config.getOrThrow<string>("LOCAL_STORAGE_ROOT"), library.externalId);
    }

    /**
     * The path of a key, which can never leave the directory of the library.
     *
     * @param library - The library.
     * @param key - The key.
     * @returns The absolute path.
     */
    private pathOf(library: LibraryContext, key: string): string {
        const root = this.directoryOf(library);
        const target = path.resolve(root, ...key.split("/").filter((part) => part.length > 0));

        if (target !== root && !target.startsWith(root + path.sep)) throw ProblemError.invalid("The key leaves the library.");

        return target;
    }

    /**
     * Every file under a directory, at any depth.
     *
     * @param directory - The directory.
     * @returns The paths.
     */
    private static async *walk(directory: string): AsyncGenerator<string> {
        const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);

        for (const entry of entries) {
            const full = path.join(directory, entry.name);

            if (entry.isDirectory()) yield* LocalProvider.walk(full);
            else if (entry.isFile()) yield full;
        }
    }
}
