import { Injectable } from "@nestjs/common";
import { ProcessType, type ProcessQueue } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { PrismaService } from "../../../database/prisma.service";
import { runTransaction } from "../../../database/transaction-context";
import { EventOutbox } from "../../events/event-outbox";
import FileMapper from "../../files/file.mapper";
import { FileStateService } from "../../files/file-state.service";
import { LibraryResolver } from "../../libraries/library.resolver";
import type { OpenLibrary } from "../../../types/libraries/library-resolver.types";
import { StorageProvider } from "../../providers/core/storage-provider";
import { ProcessQueueService } from "../../queue/process-queue.service";
import { TasksService } from "../../tasks/tasks.service";
import type { FileManagerEvent } from "../../../types/events/event.types";
import type { ListedObject } from "../../../types/providers/provider.types";
import type { LibrarySyncPageDetails } from "../../../types/queue/process-details.types";
import type { ProcessOutcome, ProcessRunner } from "../../../types/queue/process-queue.types";
import type { SyncCounts } from "../../../types/worker/library-sync-page.types";

/**
 * One page of a library synchronisation, of the largest size the provider
 * lists. Files the service did not know are adopted, known ones are brought in
 * line, and a fact is published only for what really differed; files the
 * service deleted are not brought back. The last page removes what the provider
 * no longer has and publishes `library_synchronised`.
 */
@Injectable()
export class LibrarySyncPageRunner implements ProcessRunner {
    public constructor(
        private readonly prisma: PrismaService,
        private readonly resolver: LibraryResolver,
        private readonly state: FileStateService,
        private readonly queue: ProcessQueueService,
        private readonly tasks: TasksService,
        private readonly outbox: EventOutbox,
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
            await this.tasks.finish(details.taskUuid, "failed", { reason: "the library was removed" });

            return { id: process.id, result: "skipped", reason: "the library was removed" };
        }

        const page = await library.provider.list(library.context, details.cursor, library.provider.maxPageSize);
        const counts = await this.applyPage(library, page.items);

        await this.tasks.progress(details.taskUuid, page.items.length, 0);
        await this.addCounts(details.taskUuid, counts);

        if (page.next) {
            await this.queue.enqueue(ProcessType.LIBRARY_SYNC_PAGE, { ...details, cursor: page.next, page: details.page + 1 });

            return { id: process.id, result: "succeeded" };
        }

        await this.finish(library, details);

        return { id: process.id, result: "succeeded" };
    }

    /**
     * Applies the files of a page.
     *
     * @param library - The open library.
     * @param items - The files the provider listed.
     * @returns What changed.
     */
    private async applyPage(library: OpenLibrary, items: readonly ListedObject[]): Promise<SyncCounts> {
        const counts: SyncCounts = { created: 0, updated: 0, deleted: 0 };
        const refs = items.map((item) => item.providerRef);
        const known = await this.prisma.file.findMany({ where: { libraryId: library.row.id, providerRef: { in: refs } }, include: { library: true } });
        const marks = await this.prisma.deletedRecord.findMany({ where: { modelName: "file", key: { in: refs.map((ref) => FileStateService.markKey(library.row.id, ref)) } } });
        const byRef = new Map(known.map((file) => [file.providerRef, file]));
        const deleted = new Set(marks.map((mark) => mark.key));

        const adopted: ListedObject[] = [];

        for (const item of items) {
            const file = byRef.get(item.providerRef);

            if (file) {
                const outcome = await this.state.apply(library, file, item.state);

                if (outcome === "available" || outcome === "updated") counts.updated++;
                if (item.attachments.length > 0) await this.adoptAttachments(file.id, item);
            } else if (!deleted.has(FileStateService.markKey(library.row.id, item.providerRef))) {
                adopted.push(item);
            }
        }

        await this.adopt(library, adopted);
        counts.created += adopted.length;

        await this.prisma.file.updateMany({ where: { libraryId: library.row.id, providerRef: { in: refs } }, data: { syncedAt: new Date() } });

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
     */
    private async adopt(library: OpenLibrary, items: readonly ListedObject[]): Promise<void> {
        if (items.length === 0) return;

        await runTransaction(async (tx) => {
            const now = new Date();
            const created = await tx.file.createManyAndReturn({
                data: items.map((item) => ({
                    uuid: randomUUID(),
                    libraryId: library.row.id,
                    folder: item.folder,
                    name: item.name.slice(0, 1024),
                    mediaType: item.mediaType,
                    sizeBytes: item.sizeBytes === null ? null : BigInt(item.sizeBytes),
                    durationSeconds: item.state.durationSeconds ?? null,
                    status: item.state.ready ? ("available" as const) : ("pending" as const),
                    providerRef: item.providerRef,
                    providerData: (item.state.providerData ?? {}) as object,
                    syncedAt: now,
                })),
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
                        file: { ...FileMapper.sheet(file), status: available ? "available" : "pending" },
                        renditions: available ? renditions.slice(0, 16).map((one) => FileMapper.renditionSummary(one)) : [],
                        attachments: item.attachments.map((attachment) => FileMapper.attachmentReference(LibrarySyncPageRunner.attachmentRow(file.id, attachment))),
                    },
                });
            }

            await this.outbox.record(events);
        });
    }

    /**
     * Records the attachments the provider listed and the service did not know.
     *
     * @param fileId - The internal id of the file.
     * @param item - The file as listed.
     */
    private async adoptAttachments(fileId: bigint, item: ListedObject): Promise<void> {
        if (item.attachments.length === 0) return;

        await this.prisma.attachment.createMany({ data: item.attachments.map((attachment) => LibrarySyncPageRunner.attachmentRow(fileId, attachment)), skipDuplicates: true });
    }

    /**
     * The row of an attachment found while listing.
     *
     * @param fileId - The internal id of its file.
     * @param attachment - The attachment as listed.
     * @returns The row.
     */
    private static attachmentRow(fileId: bigint, attachment: ListedObject["attachments"][number]): { fileId: bigint; kind: string; key: string; label: string | null; language: string | null; origin: "manual" | "generated"; sha256: string | null; mediaType: string; sizeBytes: number; providerRef: string } {
        return {
            fileId,
            kind: attachment.kind,
            key: attachment.key,
            label: attachment.label,
            language: attachment.language,
            origin: attachment.key.endsWith("-auto") ? "generated" : "manual",
            sha256: attachment.sha256,
            mediaType: attachment.mediaType,
            sizeBytes: attachment.sizeBytes,
            providerRef: attachment.providerRef,
        };
    }

    /**
     * Ends the synchronisation: removes the files the provider no longer has, in
     * batches, and publishes `library_synchronised`. Only files whose content had
     * arrived at the provider (`available`) are removed; a `pending` file is
     * still arriving (an upload or a copy in progress), so the provider not
     * listing it says nothing about it.
     *
     * @param library - The open library.
     * @param details - The details of the last page.
     */
    private async finish(library: OpenLibrary, details: LibrarySyncPageDetails): Promise<void> {
        const startedAt = new Date(details.startedAt);
        let deleted = 0;

        for (;;) {
            const gone = await this.prisma.file.findMany({
                where: { libraryId: library.row.id, status: "available", createdAt: { lt: startedAt }, OR: [{ syncedAt: null }, { syncedAt: { lt: startedAt } }] },
                include: { library: true },
                take: 500,
            });

            for (const file of gone) await this.state.forget(file);

            deleted += gone.length;

            if (gone.length < 500) break;
        }

        const task = await this.prisma.task.findUniqueOrThrow({ where: { uuid: details.taskUuid } });
        const counts = { ...((task.result as unknown as SyncCounts | null) ?? { created: 0, updated: 0, deleted: 0 }) };

        counts.deleted += deleted;

        await runTransaction(async () => {
            await this.tasks.finish(details.taskUuid, "completed", { ...counts });
            await this.outbox.record([{ name: "library_synchronised", body: { library: FileMapper.library(library.row), task: { uuid: details.taskUuid }, counts } }]);
        });
    }

    /**
     * Adds the counters of a page to the task.
     *
     * @param taskUuid - The task.
     * @param counts - What the page changed.
     */
    private async addCounts(taskUuid: string, counts: SyncCounts): Promise<void> {
        const task = await this.prisma.task.findUniqueOrThrow({ where: { uuid: taskUuid } });
        const current = (task.result as unknown as SyncCounts | null) ?? { created: 0, updated: 0, deleted: 0 };

        await this.prisma.task.update({ where: { uuid: taskUuid }, data: { result: { created: current.created + counts.created, updated: current.updated + counts.updated, deleted: current.deleted + counts.deleted } } });
    }
}
