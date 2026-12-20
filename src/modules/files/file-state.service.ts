import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Attachment, FileStatus, Prisma } from "@prisma/client";
import DatabaseClock from "../../database/database-clock";
import { activeClient, runTransaction } from "../../database/transaction-context";
import { EventOutbox } from "../events/event-outbox";
import JsonEquality from "../../shared/utils/json-equality.utils";
import FileMapper from "./file.mapper";
import { RenditionsCache } from "./renditions-cache";
import type { FileWithLibrary } from "../../types/files/files.types";
import type { OpenLibrary } from "../../types/libraries/library-resolver.types";
import type { ObjectState, Rendition } from "../../types/providers/provider.types";
import type { FileManagerEvent } from "../../types/events/event.types";
import type { FileFailureReason, StateOutcome } from "../../types/files/file-state.types";

/** The statuses a file waits in, before its content is available. */
const WAITING: readonly FileStatus[] = ["pending_upload", "processing"];

/**
 * The files that may become available: those that wait for their content, and
 * those the provider had given up preparing, since it can be told to prepare
 * them again, such as a video encoded again at Bunny Stream.
 */
const MAY_BECOME_AVAILABLE: Prisma.FileWhereInput = { OR: [{ status: { in: [...WAITING] } }, { status: "failed", failureReason: "provider_processing_failed" }] };

/** What a person reads of each failure. */
const FAILURE_MESSAGES: Record<FileFailureReason, string> = {
    provider_processing_failed: "The provider could not prepare the content.",
    upload_rejected: "The provider refused the content.",
};

/**
 * Brings a file in line with what its provider says, and publishes a fact only
 * for what really changed: `file_available` when the content can be read, also
 * when the provider had given up on it and has prepared it since,
 * `file_failed` when the provider gave up on it, `file_updated` when its name,
 * size, duration or type changed, `file_deleted` when the provider no longer has
 * a file whose content had arrived, and `file_expired` when the content of an
 * upload did not arrive in time.
 *
 * Every move of status is a conditional write on the status it moves from, so
 * that two workers reading the same provider apart publish one fact, and
 * nothing that needs the provider runs inside a transaction: the renditions of
 * a file becoming available are read before it opens, and a failure to read
 * them fails the whole apply, so that its job tries again rather than
 * announcing a file without them.
 */
@Injectable()
export class FileStateService {
    private readonly markDays: number;

    public constructor(
        config: ConfigService,
        private readonly outbox: EventOutbox,
        private readonly renditions: RenditionsCache,
    ) {
        this.markDays = config.getOrThrow<number>("RETENTION_DELETED_RECORD_DAYS");
    }

    /**
     * Applies the state of the provider to a file.
     *
     * @param library - The open library.
     * @param file - The file with its library.
     * @param state - What the provider says, or null when it does not have the file.
     * @param name - The name the provider gives the file now, when it tells it, as a listing does.
     * @param known - The renditions, when the caller already has them, as a listing that tells them does.
     * @returns What happened.
     * @throws ProviderError when the file becomes available and its renditions cannot be read.
     */
    public async apply(library: OpenLibrary, file: FileWithLibrary, state: ObjectState | null, name?: string, known?: readonly Rendition[]): Promise<StateOutcome> {
        if (!state) {
            if (file.status === "pending_upload") return "pending";

            await this.forget(file);

            return "gone";
        }

        if (state.failed) {
            await this.fail(file, "provider_processing_failed");

            return "failed";
        }

        const changes: Prisma.FileUpdateManyMutationInput = {};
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
        if (state.providerData && !JsonEquality.same(state.providerData, file.providerData)) changes.providerData = state.providerData as object;

        const recovers = file.status === "failed" && file.failureReason === "provider_processing_failed";
        const becomesAvailable = state.ready && (WAITING.includes(file.status) || recovers);
        const becomesProcessing = !state.ready && state.received === true && file.status === "pending_upload";

        if (!becomesAvailable && !becomesProcessing && Object.keys(changes).length === 0) return state.ready ? "unchanged" : "pending";

        if (becomesAvailable || becomesProcessing) {
            const target: "available" | "processing" = becomesAvailable ? "available" : "processing";
            const renditions = becomesAvailable
                ? [...(known ?? await RenditionsCache.ask(library, { providerRef: file.providerRef, mediaType: file.mediaType, sizeBytes: (changes.sizeBytes as bigint | undefined) ?? file.sizeBytes }))]
                : undefined;

            return await runTransaction<StateOutcome>(async (tx) => {
                const moved = await tx.file.updateMany({
                    where: { id: file.id, ...(becomesAvailable ? MAY_BECOME_AVAILABLE : { status: "pending_upload" }) },
                    data: { ...changes, status: target, expiresAt: null, failureReason: null },
                });

                if (moved.count === 0) return "unchanged";

                if (renditions) await this.renditions.keep(file.id, renditions);

                const saved = await tx.file.findUniqueOrThrow({ where: { id: file.id }, include: { library: true } });

                if (renditions) await this.outbox.record([this.availableEvent(saved, renditions, await FileStateService.attachmentsOf(saved.id))]);

                return target;
            });
        }

        return await runTransaction<StateOutcome>(async (tx) => {
            const saved = await tx.file.update({ where: { id: file.id }, data: changes, include: { library: true } });

            if (Object.keys(eventChanges).length > 0 && saved.status === "available") {
                await this.outbox.record([{ name: "file_updated", body: { file: FileMapper.reference(saved), changes: eventChanges } }]);
            }

            return "updated";
        });
    }

    /**
     * Marks a file as failed, once, and publishes `file_failed`. A file that
     * already left the waiting statuses is left as it is.
     *
     * @param file - The file with its library.
     * @param reason - Why it failed.
     * @returns Whether this call failed it.
     */
    public async fail(file: FileWithLibrary, reason: FileFailureReason): Promise<boolean> {
        return await runTransaction<boolean>(async (tx) => {
            const moved = await tx.file.updateMany({ where: { id: file.id, status: { in: [...WAITING] } }, data: { status: "failed", failureReason: reason, expiresAt: null } });

            if (moved.count === 0) return false;

            await tx.upload.deleteMany({ where: { fileId: file.id } });

            const saved = await tx.file.findUniqueOrThrow({ where: { id: file.id }, include: { library: true } });

            await this.outbox.record([{ name: "file_failed", body: { file: FileMapper.sheet(saved), failure: { reason_code: reason, message: FAILURE_MESSAGES[reason] } } }]);

            return true;
        });
    }

    /**
     * Marks a pending upload whose time has passed as expired, once, and
     * publishes `file_expired`. Whether its time has passed is decided by the
     * database clock in the same statement that moves it.
     *
     * Raw SQL for correctness: the comparison with the clock of the database
     * travels inside the update, so two workers cannot both expire the file.
     *
     * @param file - The file with its library.
     * @returns Whether this call expired it.
     */
    public async expire(file: FileWithLibrary): Promise<boolean> {
        return await runTransaction<boolean>(async (tx) => {
            const expired = await tx.$queryRaw<{ expires_at: Date }[]>`
                UPDATE "file_manager"."file"
                SET "status" = 'expired', "updated_at" = now()
                WHERE "id" = ${file.id} AND "status" = 'pending_upload' AND "expires_at" <= now()
                RETURNING "expires_at"`;

            if (expired.length === 0) return false;

            await tx.upload.deleteMany({ where: { fileId: file.id } });
            await this.outbox.record([{ name: "file_expired", body: { file: FileMapper.reference(file), expired_at: expired[0]!.expires_at.toISOString() } }]);

            return true;
        });
    }

    /**
     * The `file_available` fact of a file: its sheet, a summary of at most 16
     * renditions and the sheets of its attachments. Nothing here calls the
     * provider: the renditions come with the call.
     *
     * @param file - The file, already available.
     * @param renditions - Its renditions, as the provider told them.
     * @param attachments - Its attachments.
     * @returns The fact.
     */
    public availableEvent(file: FileWithLibrary, renditions: readonly Rendition[], attachments: readonly Pick<Attachment, "kind" | "key" | "language" | "origin">[]): FileManagerEvent {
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
     * Removes a file the provider no longer has, leaves its marks so that a late
     * notice or page does not bring it back, and publishes `file_deleted`.
     *
     * @param file - The file with its library.
     * @returns Whether this call removed it; false when another one already had.
     */
    public async forget(file: FileWithLibrary): Promise<boolean> {
        return (await this.forgetMany([file])).length > 0;
    }

    /**
     * Removes several files in one transaction: one deletion of their rows, one
     * write of their marks and one of their facts.
     *
     * Only the files this call really removes are marked and published: two
     * deletions of the same file that race (two calls, two batches that
     * overlap, a call and a synchronisation) wait for each other on its row,
     * and the one that finds it gone publishes nothing, so `file_deleted` is
     * published once.
     *
     * Raw SQL for correctness: the deletion says which rows it removed, in the
     * statement that removes them.
     *
     * @param files - The files with their library.
     * @returns The files this call removed.
     */
    public async forgetMany(files: readonly FileWithLibrary[]): Promise<FileWithLibrary[]> {
        if (files.length === 0) return [];

        return await runTransaction(async (tx) => {
            const removed = await tx.$queryRaw<{ id: bigint }[]>`
                DELETE FROM "file_manager"."file" WHERE "id" = ANY(${files.map((file) => file.id)}::bigint[]) RETURNING "id"`;
            const ids = new Set(removed.map((row) => row.id));
            const gone = files.filter((file) => ids.has(file.id));

            if (gone.length === 0) return [];

            await this.mark(gone);
            await this.outbox.record(gone.map((file) => ({ name: "file_deleted" as const, body: { file: FileMapper.reference(file) } })));

            return gone;
        });
    }

    /**
     * Leaves the marks of deleted files: by where the provider kept each one,
     * so that a synchronisation does not adopt it again, and by its `uuid`, so
     * that asking for it answers that it is gone. A mark lasts
     * `RETENTION_DELETED_RECORD_DAYS` by the database clock, then no longer
     * counts and is swept.
     *
     * Raw SQL for efficiency and correctness: one statement writes every mark,
     * timed by the database clock, moving the marks that already exist.
     *
     * @param files - The files.
     */
    public async mark(files: readonly Pick<FileWithLibrary, "libraryId" | "providerRef" | "uuid">[]): Promise<void> {
        const models = files.flatMap(() => ["file", "file_uuid"]);
        const keys = files.flatMap((file) => [FileStateService.markKey(file.libraryId, file.providerRef), file.uuid]);

        await activeClient().$executeRaw`
            INSERT INTO "operations"."deleted_record" ("model_name", "key", "deleted_at", "expires_at", "created_at")
            SELECT "mark"."model_name", "mark"."key", now(), now() + make_interval(days => ${this.markDays}::int), now()
            FROM unnest(${models}::text[], ${keys}::text[]) AS "mark"("model_name", "key")
            ON CONFLICT ("model_name", "key") DO UPDATE SET "deleted_at" = EXCLUDED."deleted_at", "expires_at" = EXCLUDED."expires_at"`;
    }

    /**
     * Whether a file with this `uuid` was deleted and its mark still counts.
     *
     * @param uuid - The `uuid` of the file.
     * @returns Whether it was.
     */
    public static async wasDeleted(uuid: string): Promise<boolean> {
        const now = await DatabaseClock.now();
        const found = await activeClient().deletedRecord.count({ where: { modelName: "file_uuid", key: uuid, expiresAt: { gt: now } } });

        return found > 0;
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

    /**
     * The attachments of a file, as its facts list them.
     *
     * @param fileId - The internal id of the file.
     * @returns The attachments, by kind and key.
     */
    private static async attachmentsOf(fileId: bigint): Promise<Attachment[]> {
        return await activeClient().attachment.findMany({ where: { fileId }, orderBy: [{ kind: "asc" }, { key: "asc" }] });
    }
}

