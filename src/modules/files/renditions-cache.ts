import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma } from "@prisma/client";
import { activeClient } from "../../database/transaction-context";
import { StorageProvider } from "../providers/core/storage-provider";
import type { FileWithLibrary } from "../../types/files/files.types";
import type { StoredRendition } from "../../types/files/file-state.types";
import type { OpenLibrary } from "../../types/libraries/library-resolver.types";
import type { Rendition } from "../../types/providers/provider.types";

/**
 * The renditions of each file, kept in its row with the time the provider told
 * them, so that a list of files does not ask the provider once per file. What
 * was told is trusted for `RENDITIONS_CACHE_SECONDS`; past that it is asked
 * again and kept. A listing that already tells them, and the moment a file
 * becomes available, keep them too.
 */
@Injectable()
export class RenditionsCache {
    private readonly maxAgeMs: number;

    public constructor(config: ConfigService) {
        this.maxAgeMs = config.getOrThrow<number>("RENDITIONS_CACHE_SECONDS") * 1000;
    }

    /**
     * The renditions of a file, from its row while they are fresh, from the
     * provider otherwise.
     *
     * @param library - The open library of the file.
     * @param file - The file.
     * @param now - The time now, by the database.
     * @returns The renditions.
     * @throws ProviderError when the provider cannot tell them.
     */
    public async of(library: OpenLibrary, file: FileWithLibrary, now: Date): Promise<Rendition[]> {
        const kept = RenditionsCache.read(file);

        if (kept && file.renditionsAt && now.getTime() - file.renditionsAt.getTime() < this.maxAgeMs) return kept;

        const renditions = await RenditionsCache.ask(library, file);

        await this.keep(file.id, renditions);

        return renditions;
    }

    /**
     * Asks the provider for the renditions of a file.
     *
     * @param library - The open library of the file.
     * @param file - The file.
     * @returns The renditions; only the original when the provider has no others.
     * @throws ProviderError when the provider cannot tell them.
     */
    public static async ask(library: OpenLibrary, file: Pick<FileWithLibrary, "providerRef" | "mediaType" | "sizeBytes">): Promise<Rendition[]> {
        const sizeBytes = file.sizeBytes === null ? null : Number(file.sizeBytes);

        if (!library.provider.can("renditions")) return [StorageProvider.original(file.mediaType, sizeBytes)];

        return await library.provider.renditions(library.context, file.providerRef, file.mediaType, sizeBytes);
    }

    /**
     * Keeps the renditions of a file in its row, timed by the database clock.
     *
     * Raw SQL for correctness: the time they were told is the database's.
     *
     * @param fileId - The internal id of the file.
     * @param renditions - The renditions.
     */
    public async keep(fileId: bigint, renditions: readonly Rendition[]): Promise<void> {
        const value = JSON.stringify(RenditionsCache.toRow(renditions));

        await activeClient().$executeRaw`UPDATE "file_manager"."file" SET "renditions" = ${value}::jsonb, "renditions_at" = now() WHERE "id" = ${fileId}`;
    }

    /**
     * The renditions kept in a row, whatever their age.
     *
     * @param file - The file.
     * @returns The renditions, or null when none are kept.
     */
    public static read(file: Pick<FileWithLibrary, "renditions">): Rendition[] | null {
        if (!Array.isArray(file.renditions)) return null;

        return (file.renditions as unknown as StoredRendition[]).map((one) => ({
            key: one.key,
            kind: one.kind,
            ...(one.media_type ? { mediaType: one.media_type } : {}),
            hasAudio: one.has_audio,
            hasVideo: one.has_video,
            sizeBytes: one.size_bytes,
            ...(one.height !== undefined ? { height: one.height } : {}),
        }));
    }

    /**
     * The renditions as a row keeps them.
     *
     * @param renditions - The renditions.
     * @returns The value of the column.
     */
    public static toRow(renditions: readonly Rendition[]): Prisma.InputJsonArray {
        return renditions.map((one) => ({
            key: one.key,
            kind: one.kind,
            ...(one.mediaType ? { media_type: one.mediaType } : {}),
            has_audio: one.hasAudio,
            has_video: one.hasVideo,
            size_bytes: one.sizeBytes,
            ...(one.height !== undefined ? { height: one.height } : {}),
        }));
    }
}
