import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ProcessType, type FileStatus, type Prisma, type ProcessQueue } from "@prisma/client";
import { randomUUID } from "node:crypto";
import DatabaseClock from "../../../database/database-clock";
import { PrismaService } from "../../../database/prisma.service";
import { runTransaction } from "../../../database/transaction-context";
import JsonEquality from "../../../shared/utils/json-equality.utils";
import { Semaphore } from "../../../shared/utils/semaphore";
import { EventOutbox } from "../../events/event-outbox";
import FileMapper from "../../files/file.mapper";
import { FileStateService } from "../../files/file-state.service";
import { RenditionsCache } from "../../files/renditions-cache";
import { LibraryResolver } from "../../libraries/library.resolver";
import type { OpenLibrary } from "../../../types/libraries/library-resolver.types";
import { StorageProvider } from "../../providers/core/storage-provider";
import { ProcessQueueService } from "../../queue/process-queue.service";
import { TasksService } from "../../tasks/tasks.service";
import type { FileManagerEvent, ImportedStatus } from "../../../types/events/event.types";
import type { ListedAttachment, ListedObject } from "../../../types/providers/provider.types";
import type { LibrarySyncPageDetails } from "../../../types/queue/process-details.types";
import type { ProcessOutcome, ProcessRunner } from "../../../types/queue/process-queue.types";
import type { SyncCounts, SyncedFile, WithheldReason } from "../../../types/worker/library-sync-page.types";

/** How many files not listed are confirmed with the provider at once. */
const CONFIRM_BATCH = 200;

/** How many confirmations go to the provider at the same time. */
const CONFIRM_CONCURRENCY = 8;

/**
 * One page of a library synchronisation, of the largest size the provider
 * lists. Files the service did not know are adopted, known ones are brought in
 * line, and a fact is published only for what really differed; files the
 * service deleted are not brought back. When the provider lists every
 * attachment, the attachments of a known file are brought in line too: new ones
 * are stored, changed ones updated and those the provider no longer has
 * removed.
 *
 * Every file a page lists is stamped with the task of the synchronisation,
 * its generation, so that the last page knows which files were not listed
 * without comparing the clocks of the replicas that ran the pages. Those files
 * are removed only once the provider itself says it does not have them, one
 * call per file and at most `LIBRARY_SYNC_MAX_CONFIRMATIONS` per
 * synchronisation: a listing that pages by number over a list that changes
 * can leave a file out. Nothing is removed when a library that has files is
 * listed empty, nor when more than `LIBRARY_SYNC_MAX_DELETE_PERCENT` of its
 * files would go, since both are more likely a fault of the provider than a
 * person deleting: the removals are withheld and `notification_generated`
 * says so. A file pending its upload is never removed here: the provider is
 * not expected to have it yet, and the check of its upload decides.
 *
 * The counters of a page are kept as a part of the task, so a page that runs
 * twice counts once.
 */
@Injectable()
export class LibrarySyncPageRunner implements ProcessRunner {
    public constructor(
        private readonly prisma: PrismaService,
        private readonly resolver: LibraryResolver,
        private readonly state: FileStateService,
        private readonly renditions: RenditionsCache,
        private readonly queue: ProcessQueueService,
        private readonly tasks: TasksService,
        private readonly outbox: EventOutbox,
        private readonly config: ConfigService,
    ) {}

    /**
     * Runs the job.
     *
     * @param process - The job.
     * @returns How it went.
     */
    public async run(process: ProcessQueue): Promise<ProcessOutcome> {
        const details = process.details as unknown as LibrarySyncPageDetails;
        const library = await this.resolver.openById(BigInt(details.libraryId));

        if (!library) {
            await this.tasks.finish(details.taskUuid, { status: "failed", reason: "library_removed" });

            return { id: process.id, result: "skipped", reason: "the library was removed" };
        }

        const listedAt = await DatabaseClock.now(this.prisma);
        const page = await library.provider.list(library.context, details.cursor, library.provider.maxPageSize);
        const counts = await this.applyPage(library, page.items, details.taskUuid, listedAt);

        await this.tasks.recordPart(details.taskUuid, `page:${details.page}`, { done: page.items.length, failed: 0, counts: { created: counts.created, updated: counts.updated } });

        if (page.next) {
            await this.queue.enqueue(ProcessType.LIBRARY_SYNC_PAGE, { ...details, cursor: page.next, page: details.page + 1 });

            return { id: process.id, result: "succeeded" };
        }

        await this.finish(library, details);

        return { id: process.id, result: "succeeded" };
    }

    /**
     * Applies the files of a page and stamps them with the generation.
     *
     * A file that did not change is not written, beyond that stamp: what the
     * provider says is compared with what is kept by content, never as text,
     * since `jsonb` keeps the keys of an object in its own order. The
     * renditions a listing gave count as just read, so the files whose
     * renditions are kept have their cache renewed by one statement for the
     * page rather than one write for each.
     *
     * @param library - The open library.
     * @param items - The files the provider listed.
     * @param generation - The task of the synchronisation.
     * @param listedAt - When the page was asked for, by the database clock: attachments written after it are left alone.
     * @returns What changed.
     */
    private async applyPage(library: OpenLibrary, items: readonly ListedObject[], generation: string, listedAt: Date): Promise<SyncCounts> {
        const counts: SyncCounts = { created: 0, updated: 0, deleted: 0 };
        const refs = items.map((item) => item.providerRef);
        const known = await this.prisma.file.findMany({ where: { libraryId: library.row.id, providerRef: { in: refs } }, include: { library: true, attachments: true } });
        const marks = await this.prisma.deletedRecord.findMany({ where: { modelName: "file", key: { in: refs.map((ref) => FileStateService.markKey(library.row.id, ref)) }, expiresAt: { gt: listedAt } } });
        const byRef = new Map(known.map((file) => [file.providerRef, file]));
        const deleted = new Set(marks.map((mark) => mark.key));
        const adopted: ListedObject[] = [];

        for (const item of items) {
            const file = byRef.get(item.providerRef);

            if (file) {
                const outcome = await this.state.apply(library, file, item.state, item.name.slice(0, 1024), item.renditions);
                const attachmentsChanged = library.provider.listsAttachments
                    ? await this.reconcileAttachments(file, item, listedAt)
                    : await this.adoptAttachments(file.id, item);

                if (item.renditions && outcome !== "available" && file.status === "available" && !JsonEquality.same(RenditionsCache.toRow(item.renditions), file.renditions)) {
                    await this.renditions.keep(file.id, item.renditions);
                }

                if (outcome === "available" || outcome === "updated" || outcome === "failed" || attachmentsChanged) counts.updated++;
            } else if (!deleted.has(FileStateService.markKey(library.row.id, item.providerRef))) {
                adopted.push(item);
            }
        }

        await this.adopt(library, adopted, generation, listedAt);
        counts.created += adopted.length;

        await this.prisma.file.updateMany({
            where: { libraryId: library.row.id, providerRef: { in: refs }, OR: [{ syncGeneration: null }, { syncGeneration: { not: generation } }] },
            data: { syncGeneration: generation, syncedAt: listedAt },
        });

        const confirmed = items.filter((item) => item.renditions).map((item) => item.providerRef);

        if (confirmed.length > 0) await this.prisma.file.updateMany({ where: { libraryId: library.row.id, providerRef: { in: confirmed }, status: "available" }, data: { renditionsAt: listedAt } });

        return counts;
    }

    /**
     * Adopts the files of a page created outside the service, all in one
     * transaction: one insert for the files, one for their attachments and one
     * for their facts. No call goes to the provider: the listing told everything.
     * Each file is announced as `file_imported`, never as `file_created` nor
     * `file_available`: it was already in the provider, and whoever acts on new
     * files must not take a whole catalogue for new.
     *
     * @param library - The open library.
     * @param items - The files as listed.
     * @param generation - The task of the synchronisation.
     * @param now - The time now, by the database.
     */
    private async adopt(library: OpenLibrary, items: readonly ListedObject[], generation: string, now: Date): Promise<void> {
        if (items.length === 0) return;

        const pendingUntil = new Date(now.getTime() + this.config.getOrThrow<number>("UPLOAD_VERIFICATION_MAX_HOURS") * 3_600_000);

        await runTransaction(async (tx) => {
            const created = await tx.file.createManyAndReturn({
                data: items.map((item) => {
                    const status = LibrarySyncPageRunner.statusOf(item);

                    return {
                        uuid: randomUUID(),
                        libraryId: library.row.id,
                        folder: item.folder,
                        name: item.name.slice(0, 1024),
                        mediaType: item.mediaType,
                        sizeBytes: item.sizeBytes === null ? null : BigInt(item.sizeBytes),
                        durationSeconds: item.state.durationSeconds ?? null,
                        status,
                        ...(status === "failed" ? { failureReason: "provider_processing_failed" } : {}),
                        ...(status === "pending_upload" ? { expiresAt: pendingUntil } : {}),
                        providerRef: item.providerRef,
                        providerData: (item.state.providerData ?? {}) as object,
                        ...(status === "available" && item.renditions ? { renditions: RenditionsCache.toRow(item.renditions), renditionsAt: now } : {}),
                        syncedAt: now,
                        syncGeneration: generation,
                    };
                }),
                include: { library: true },
            });
            const byRef = new Map(items.map((item) => [item.providerRef, item]));
            const attachments = created.flatMap((file) => (byRef.get(file.providerRef)?.attachments ?? []).map((attachment) => LibrarySyncPageRunner.attachmentRow(file.id, attachment)));

            if (attachments.length > 0) await tx.attachment.createMany({ data: attachments, skipDuplicates: true });

            const events: FileManagerEvent[] = [];

            for (const file of created) {
                const item = byRef.get(file.providerRef)!;
                const available = file.status === "available";
                const renditions = item.renditions ?? [StorageProvider.original(file.mediaType, file.sizeBytes === null ? null : Number(file.sizeBytes))];

                events.push({
                    name: "file_imported",
                    body: {
                        file: { ...FileMapper.sheet(file), status: file.status as ImportedStatus },
                        renditions: available ? renditions.slice(0, 16).map((one) => FileMapper.renditionSummary(one)) : [],
                        attachments: item.attachments.map((attachment) => FileMapper.attachmentReference(LibrarySyncPageRunner.attachmentRow(file.id, attachment))),
                    },
                });
            }

            await this.outbox.record(events);
        });
    }

    /**
     * The status of a file adopted as the listing shows it.
     *
     * @param item - The file as listed.
     * @returns Its status.
     */
    private static statusOf(item: ListedObject): FileStatus {
        if (item.state.ready) return "available";
        if (item.state.failed) return "failed";

        return item.state.received ? "processing" : "pending_upload";
    }

    /**
     * Records the attachments the provider listed and the service did not know.
     *
     * @param fileId - The internal id of the file.
     * @param item - The file as listed.
     * @returns Whether any was recorded.
     */
    private async adoptAttachments(fileId: bigint, item: ListedObject): Promise<boolean> {
        if (item.attachments.length === 0) return false;

        const created = await this.prisma.attachment.createMany({ data: item.attachments.map((attachment) => LibrarySyncPageRunner.attachmentRow(fileId, attachment)), skipDuplicates: true });

        return created.count > 0;
    }

    /**
     * Brings the attachments of a known file in line with a listing that tells
     * all of them: stores the new ones, updates the label and language of the
     * changed ones and removes those the provider no longer has, publishing
     * `attachment_stored` or `attachment_removed` for each. An attachment
     * written after the page was asked for is left alone: the listing could not
     * know it.
     *
     * @param file - The file with its attachments.
     * @param item - The file as listed.
     * @param listedAt - When the page was asked for.
     * @returns Whether anything changed.
     */
    private async reconcileAttachments(file: SyncedFile, item: ListedObject, listedAt: Date): Promise<boolean> {
        const listed = new Map(item.attachments.map((attachment) => [`${attachment.kind}/${attachment.key}`, attachment]));
        const stored = new Map(file.attachments.map((attachment) => [`${attachment.kind}/${attachment.key}`, attachment]));
        const added = [...listed.entries()].filter(([name]) => !stored.has(name)).map(([, attachment]) => attachment);
        const changed = [...listed.entries()].flatMap(([name, attachment]) => {
            const row = stored.get(name);

            return row && row.updatedAt < listedAt && (row.label !== attachment.label || row.language !== attachment.language) ? [{ row, attachment }] : [];
        });
        const removed = [...stored.entries()].filter(([name, row]) => !listed.has(name) && row.updatedAt < listedAt).map(([, row]) => row);

        if (added.length === 0 && changed.length === 0 && removed.length === 0) return false;

        await runTransaction(async (tx) => {
            const events: FileManagerEvent[] = [];
            const reference = FileMapper.reference(file);

            if (added.length > 0) {
                const rows = added.map((attachment) => LibrarySyncPageRunner.attachmentRow(file.id, attachment));

                await tx.attachment.createMany({ data: rows, skipDuplicates: true });

                for (const row of rows) events.push({ name: "attachment_stored", body: { file: reference, attachment: { ...FileMapper.attachmentReference(row), sha256: row.sha256 } } });
            }

            for (const { row, attachment } of changed) {
                const saved = await tx.attachment.update({ where: { id: row.id }, data: { label: attachment.label, language: attachment.language } });

                if (row.language !== attachment.language) events.push({ name: "attachment_stored", body: { file: reference, attachment: { ...FileMapper.attachmentReference(saved), sha256: saved.sha256 } } });
            }

            if (removed.length > 0) {
                await tx.attachment.deleteMany({ where: { id: { in: removed.map((row) => row.id) } } });

                for (const row of removed) events.push({ name: "attachment_removed", body: { file: reference, attachment: FileMapper.attachmentReference(row) } });
            }

            await this.outbox.record(events);
        });

        return true;
    }

    /**
     * The row of an attachment found while listing: its origin is what the
     * provider told, and its content is unknown until the service reads it.
     *
     * @param fileId - The internal id of its file.
     * @param attachment - The attachment as listed.
     * @returns The row.
     */
    private static attachmentRow(fileId: bigint, attachment: ListedAttachment): Prisma.AttachmentCreateManyInput & { kind: string; key: string; language: string | null; origin: "manual" | "generated"; sha256: string | null } {
        return {
            fileId,
            kind: attachment.kind,
            key: attachment.key,
            label: attachment.label,
            language: attachment.language,
            origin: attachment.origin,
            contentState: attachment.sha256 ? "known" : "unknown",
            sha256: attachment.sha256,
            mediaType: attachment.mediaType,
            sizeBytes: attachment.sizeBytes,
            providerRef: attachment.providerRef,
        };
    }

    /**
     * Ends the synchronisation: removes the files the provider no longer has,
     * once it confirmed each one, unless the removals look like a fault, and
     * publishes `library_synchronised`.
     *
     * @param library - The open library.
     * @param details - The details of the last page.
     */
    private async finish(library: OpenLibrary, details: LibrarySyncPageDetails): Promise<void> {
        const generation = details.taskUuid;
        const notListed: Prisma.FileWhereInput = { libraryId: library.row.id, status: { not: "pending_upload" }, OR: [{ syncGeneration: null }, { syncGeneration: { not: generation } }] };
        const task = await this.tasks.find(generation);
        const listed = task?.done ?? 0;
        const files = await this.prisma.file.count({ where: { libraryId: library.row.id, status: { not: "pending_upload" } } });
        const candidates = await this.prisma.file.count({ where: notListed });
        const percent = this.config.getOrThrow<number>("LIBRARY_SYNC_MAX_DELETE_PERCENT");
        let withheld = 0;
        let reason: WithheldReason | null = null;

        if (candidates > 0 && listed === 0) {
            withheld = candidates;
            reason = "empty_listing";
        } else if (candidates > 0 && candidates * 100 > files * percent) {
            withheld = candidates;
            reason = "over_percent";
        } else if (candidates > 0) {
            await this.confirmAndRemove(library, notListed, generation);

            withheld = await this.prisma.file.count({ where: notListed });
            reason = withheld > 0 ? "confirmations_exhausted" : null;
        }

        const parts = (await this.tasks.find(generation))?.parts as Record<string, { done: number; failed: number; counts: Record<string, number> }> | undefined;
        const sums = TasksService.sum(parts ?? {});
        const counts: SyncCounts = { created: sums.counts.created ?? 0, updated: sums.counts.updated ?? 0, deleted: sums.counts.deleted ?? 0 };
        const outcome = reason === null ? "clean" : reason === "confirmations_exhausted" ? "partial" : "withheld";

        await runTransaction(async () => {
            const closed = await this.tasks.finish(generation, { status: "completed", outcome, result: { ...counts, ...(reason ? { deletions_withheld: withheld, withheld_reason: reason } : {}) } });

            if (!closed) return;

            const events: FileManagerEvent[] = [{ name: "library_synchronised", body: { library: FileMapper.library(library.row), task: { uuid: generation, outcome }, counts } }];

            if (reason) {
                events.push({
                    name: "notification_generated",
                    body: {
                        notification: {
                            kind: "library_sync_deletions_withheld",
                            severity: "warning",
                            details_version: 2,
                            details: { library: FileMapper.library(library.row), task_uuid: generation, files_not_listed: withheld, reason, files, max_delete_percent: percent, max_confirmations: this.config.getOrThrow<number>("LIBRARY_SYNC_MAX_CONFIRMATIONS") },
                        },
                    },
                });
            }

            await this.outbox.record(events);
        });
    }

    /**
     * Asks the provider for each file the synchronisation did not list, at
     * most `LIBRARY_SYNC_MAX_CONFIRMATIONS` of them: those it does not have are
     * removed, one transaction per batch, and those it has are stamped with
     * the generation, since only the listing missed them. Each batch is a part
     * of the task, named after its first file, so that a batch done twice
     * counts its removals once.
     *
     * @param library - The open library.
     * @param notListed - The files the synchronisation did not list.
     * @param generation - The task of the synchronisation.
     */
    private async confirmAndRemove(library: OpenLibrary, notListed: Prisma.FileWhereInput, generation: string): Promise<void> {
        const limit = this.config.getOrThrow<number>("LIBRARY_SYNC_MAX_CONFIRMATIONS");
        const semaphore = new Semaphore(CONFIRM_CONCURRENCY);
        let confirmed = 0;
        let after = 0n;

        while (confirmed < limit) {
            const batch = await this.prisma.file.findMany({ where: { AND: [notListed, { id: { gt: after } }] }, include: { library: true }, orderBy: { id: "asc" }, take: Math.min(CONFIRM_BATCH, limit - confirmed) });

            if (batch.length === 0) return;

            const states = await Promise.all(batch.map((file) => semaphore.run(() => library.provider.stat(library.context, file.providerRef))));
            const gone = batch.filter((_, index) => states[index] === null);
            const present = batch.filter((_, index) => states[index] !== null);

            const removed = await runTransaction(async (tx) => {
                const forgotten = await this.state.forgetMany(gone);

                if (present.length > 0) await tx.file.updateMany({ where: { id: { in: present.map((file) => file.id) } }, data: { syncGeneration: generation } });

                return forgotten.length;
            });
            await this.tasks.recordPart(generation, `removed:${batch[0]!.uuid}`, { done: 0, failed: 0, counts: { deleted: removed } });

            confirmed += batch.length;
            after = batch.at(-1)!.id;
        }
    }
}
