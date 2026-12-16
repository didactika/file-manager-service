import { Injectable } from "@nestjs/common";
import { ProcessType, type ProcessQueue } from "@prisma/client";
import { runTransaction } from "../../../database/transaction-context";
import { LibraryResolver } from "../../libraries/library.resolver";
import { ProcessQueueService } from "../../queue/process-queue.service";
import { TasksService } from "../../tasks/tasks.service";
import type { LibrarySyncDetails } from "../../../types/queue/process-details.types";
import type { ProcessOutcome, ProcessRunner } from "../../../types/queue/process-queue.types";

/**
 * Starts a library synchronisation: marks the task as running, by the
 * database clock, and queues the first page. Each page queues the next one,
 * since a provider gives the start of a page only with the previous one.
 */
@Injectable()
export class LibrarySyncRunner implements ProcessRunner {
    public constructor(
        private readonly resolver: LibraryResolver,
        private readonly queue: ProcessQueueService,
        private readonly tasks: TasksService,
    ) {}

    /**
     * Runs the job.
     *
     * @param process - The job.
     * @returns How it went.
     */
    public async run(process: ProcessQueue): Promise<ProcessOutcome> {
        const details = process.details as unknown as LibrarySyncDetails;
        const library = await this.resolver.openById(BigInt(details.libraryId));

        if (!library) {
            await this.tasks.finish(details.taskUuid, { status: "failed", reason: "library_removed" });

            return { id: process.id, result: "skipped", reason: "the library was removed" };
        }

        await runTransaction(async () => {
            const startedAt = await this.tasks.start(details.taskUuid);

            await this.queue.enqueue(ProcessType.LIBRARY_SYNC_PAGE, { taskUuid: details.taskUuid, libraryId: details.libraryId, cursor: null, page: 1, startedAt: startedAt.toISOString(), ...(details.scheduled ? { scheduled: true } : {}) });
        });

        return { id: process.id, result: "succeeded" };
    }
}
