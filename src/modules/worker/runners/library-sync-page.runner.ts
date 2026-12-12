import { Injectable } from "@nestjs/common";
import { ProcessType, type ProcessQueue } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { PrismaService } from "../../../database/prisma.service";
import { runTransaction } from "../../../database/transaction-context";
import { EventOutbox } from "../../events/event-outbox";
import FileMapper from "../../files/file.mapper";
import { FileStateService } from "../../files/file-state.service";
import { LibraryResolver, type OpenLibrary } from "../../libraries/library.resolver";
import { ProcessQueueService } from "../../queue/process-queue.service";
import { TasksService } from "../../tasks/tasks.service";
import type { FileManagerEvent } from "../../../types/events/event.types";
import type { ListedObject } from "../../../types/providers/provider.types";
import type { LibrarySyncPageDetails } from "../../../types/queue/process-details.types";
import type { ProcessOutcome, ProcessRunner } from "../../../types/queue/process-queue.types";

/** The counters of a synchronisation, kept in the task as it goes. */
interface SyncCounts {
    created: number;
    updated: number;
    deleted: number;
}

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

        for (const item of items) {
            const file = byRef.get(item.providerRef);

            if (file) {
                const outcome = await this.state.apply(library, file, item.state);

                if (outcome === "available" || outcome === "updated") counts.updated++;
                if (item.attachments.length > 0) await this.adoptAttachments(file.id, item);
            } else if (!deleted.has(FileStateService.markKey(library.row.id, item.providerRef))) {
                await this.adopt(library, item);
                counts.created++;
            }
        }

        await this.prisma.file.updateMany({ where: { libraryId: library.row.id, providerRef: { in: refs } }, data: { syncedAt: new Date() } });

        return counts;
    }

    /**
     * Adopts a file created outside the service.
     *
     * @param library - The open library.
     * @param item - The file as listed.
     */
    private async adopt(library: OpenLibrary, item: ListedObject): Promise<void> {
        await runTransaction(async (tx) => {
            const created = await tx.file.create({
                data: {
                    uuid: randomUUID(),
                    libraryId: library.row.id,
                    folder: item.folder,
                    name: item.name.slice(0, 1024),
                    mediaType: item.mediaType,
                    sizeBytes: item.sizeBytes === null ? null : BigInt(item.sizeBytes),
                    durationSeconds: item.state.durationSeconds ?? null,
                    status: item.state.ready ? "available" : "pending",
                    providerRef: item.providerRef,
                    providerData: (item.state.providerData ?? {}) as object,
                    syncedAt: new Date(),
                },
                include: { library: true },
            });

            await this.adoptAttachments(created.id, item);

            const events: FileManagerEvent[] = [{ name: "file_created", body: { file: FileMapper.sheet(created) } }];

            if (created.status === "available") events.push(await this.state.availableEvent(library, created));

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

        await this.prisma.attachment.createMany({
            data: item.attachments.map((attachment) => ({
                fileId,
                kind: attachment.kind,
                key: attachment.key,
                label: attachment.label,
                language: attachment.language,
                origin: attachment.key.endsWith("-auto") ? "generated" as const : "manual" as const,
                sha256: attachment.sha256,
                mediaType: attachment.mediaType,
                sizeBytes: attachment.sizeBytes,
                providerRef: attachment.providerRef,
            })),
            skipDuplicates: true,
        });
    }

    /**
     * Ends the synchronisation: removes the files the provider no longer has, in
     * batches, and publishes `library_synchronised`.
     *
     * @param library - The open library.
     * @param details - The details of the last page.
     */
    private async finish(library: OpenLibrary, details: LibrarySyncPageDetails): Promise<void> {
        const startedAt = new Date(details.startedAt);
        let deleted = 0;

        for (;;) {
            const gone = await this.prisma.file.findMany({
                where: { libraryId: library.row.id, createdAt: { lt: startedAt }, OR: [{ syncedAt: null }, { syncedAt: { lt: startedAt } }] },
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
