import { Injectable } from "@nestjs/common";
import type { Attachment, Prisma } from "@prisma/client";
import { activeClient, runTransaction } from "../../database/transaction-context";
import { EventOutbox } from "../events/event-outbox";
import FileMapper from "./file.mapper";
import type { FileWithLibrary } from "../../types/files/files.types";
import type { OpenLibrary } from "../../types/libraries/library-resolver.types";
import type { ObjectState, Rendition } from "../../types/providers/provider.types";
import { StorageProvider } from "../providers/core/storage-provider";
import type { FileManagerEvent } from "../../types/events/event.types";
import type { StateOutcome } from "../../types/files/file-state.types";

const DELETED_RECORD_DAYS = 30;

/**
 * Brings a file in line with what its provider says, and publishes a fact only
 * for what really changed: `file_available` when the content arrived,
 * `file_updated` when its size, duration or type changed, `file_deleted` when the
 * provider no longer has a file that was available.
 */
@Injectable()
export class FileStateService {
    public constructor(private readonly outbox: EventOutbox) {}

    /**
     * Applies the state of the provider to a file.
     *
     * @param library - The open library.
     * @param file - The file with its library.
     * @param state - What the provider says, or null when it does not have the file.
     * @param name - The name the provider gives the file now, when it tells it, as a listing does.
     * @returns What happened.
     */
    public async apply(library: OpenLibrary, file: FileWithLibrary, state: ObjectState | null, name?: string): Promise<StateOutcome> {
        if (!state) {
            // A pending file has no content at the provider yet: that is the
            // normal state before its upload, not a deletion.
            if (file.status === "pending") return "pending";

            await this.forget(file);

            return "gone";
        }

        if (state.failed) return "failed";

        const changes: Prisma.FileUpdateInput = {};
        const eventChanges: Record<string, unknown> = {};

        if (name !== undefined && name.length > 0 && name !== file.name) {
            changes.name = name;
            eventChanges.name = name;
        }

        if (state.sizeBytes !== undefined && state.sizeBytes !== null && BigInt(state.sizeBytes) !== file.sizeBytes) {
            changes.sizeBytes = BigInt(state.sizeBytes);
            eventChanges.size_bytes = state.sizeBytes;
        }

        if (state.durationSeconds !== undefined && state.durationSeconds !== null && state.durationSeconds !== file.durationSeconds) {
            changes.durationSeconds = state.durationSeconds;
            eventChanges.media = { duration_seconds: state.durationSeconds };
        }

        if (state.sha256 && state.sha256 !== file.sha256) changes.sha256 = state.sha256;
        if (state.providerData && JSON.stringify(state.providerData) !== JSON.stringify(file.providerData)) changes.providerData = state.providerData as object;

        const becomesAvailable = state.ready && file.status === "pending";

        if (becomesAvailable) changes.status = "available";
        if (Object.keys(changes).length === 0) return state.ready ? "unchanged" : "pending";

        return await runTransaction(async (tx) => {
            const saved = await tx.file.update({ where: { id: file.id }, data: changes, include: { library: true } });
            const events: FileManagerEvent[] = [];

            if (becomesAvailable) {
                events.push(await this.availableEvent(library, saved));
            } else if (Object.keys(eventChanges).length > 0 && saved.status === "available") {
                events.push({ name: "file_updated", body: { file: FileMapper.reference(saved), changes: eventChanges } });
            }

            await this.outbox.record(events);

            return becomesAvailable ? "available" : "updated";
        });
    }

    /**
     * The `file_available` fact of a file: its sheet, a summary of at most 16
     * renditions and the sheets of its attachments.
     *
     * @param library - The open library.
     * @param file - The file, already available.
     * @param known - Renditions and attachments already known, which saves asking for them.
     * @returns The fact.
     */
    public async availableEvent(library: OpenLibrary, file: FileWithLibrary, known: { renditions?: readonly Rendition[]; attachments?: readonly Pick<Attachment, "kind" | "key" | "language" | "origin">[] } = {}): Promise<FileManagerEvent> {
        const sizeBytes = file.sizeBytes === null ? null : Number(file.sizeBytes);
        const renditions = known.renditions
            ?? (library.provider.can("renditions")
                ? await library.provider.renditions(library.context, file.providerRef, file.mediaType, sizeBytes).catch(() => [])
                : [StorageProvider.original(file.mediaType, sizeBytes)]);
        const attachments = known.attachments ?? await activeClient().attachment.findMany({ where: { fileId: file.id }, orderBy: [{ kind: "asc" }, { key: "asc" }] });

        return {
            name: "file_available",
            body: {
                file: FileMapper.sheet(file),
                renditions: renditions.slice(0, 16).map((one) => FileMapper.renditionSummary(one)),
                attachments: attachments.map((one) => FileMapper.attachmentReference(one)),
            },
        };
    }

    /**
     * Removes a file the provider no longer has, leaves a mark so that a late
     * notice or page does not bring it back, and publishes `file_deleted`.
     *
     * @param file - The file with its library.
     */
    public async forget(file: FileWithLibrary): Promise<void> {
        await runTransaction(async (tx) => {
            await tx.file.delete({ where: { id: file.id } });
            await FileStateService.mark(file);
            await this.outbox.record([{ name: "file_deleted", body: { file: FileMapper.reference(file) } }]);
        });
    }

    /**
     * Leaves the mark of a deleted file.
     *
     * @param file - The file with its library.
     */
    public static async mark(file: Pick<FileWithLibrary, "libraryId" | "providerRef">): Promise<void> {
        const now = new Date();
        const key = FileStateService.markKey(file.libraryId, file.providerRef);

        await activeClient().deletedRecord.upsert({
            where: { modelName_key: { modelName: "file", key } },
            create: { modelName: "file", key, deletedAt: now, expiresAt: new Date(now.getTime() + DELETED_RECORD_DAYS * 86_400_000) },
            update: { deletedAt: now, expiresAt: new Date(now.getTime() + DELETED_RECORD_DAYS * 86_400_000) },
        });
    }

    /**
     * The key of the mark of a deleted file.
     *
     * @param libraryId - The internal id of its library.
     * @param providerRef - Where the provider kept it.
     * @returns The key.
     */
    public static markKey(libraryId: bigint, providerRef: string): string {
        return `${libraryId.toString()}:${providerRef}`;
    }
}
