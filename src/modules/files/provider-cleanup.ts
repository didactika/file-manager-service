import { Injectable } from "@nestjs/common";
import { ProcessStatus, ProcessType } from "@prisma/client";
import DatabaseClock from "../../database/database-clock";
import { ProcessQueueService } from "../queue/process-queue.service";
import type { ScheduledCleanup } from "../../types/files/provider-cleanup.types";
import type { FileWithLibrary } from "../../types/files/files.types";
import type { ProviderObjectDetails } from "../../types/queue/process-details.types";

/**
 * The jobs that remove at a provider what no file owns, so that nothing is
 * left there when a process stops half way or a provider fails:
 *
 * - `PROVIDER_ORPHAN_CLEANUP`, queued as soon as a provider reserved a new
 *   file and due {@link ProviderCleanup.RESERVATION_MS} later by the database
 *   clock. Finishing the file cancels it in the transaction that finishes it;
 *   when the process stops before that, it removes what was reserved.
 * - `PROVIDER_OBJECT_DELETION`, queued in the transaction that deletes a file
 *   here and due {@link ProviderCleanup.DELETION_DELAY_MS} later. The removal
 *   at the provider is tried at once after that transaction; when it works the
 *   job is cancelled, and when it fails, or the process stops first, the job
 *   tries again with the backoff of the worker.
 *
 * The delay is computed from the database clock (`SELECT now()`), the clock
 * the claim compares with.
 */
@Injectable()
export class ProviderCleanup {
    /** How long the creation of a file may take between its reservation at the provider and its finished row. */
    public static readonly RESERVATION_MS = 10 * 60_000;

    /** How long after a file is deleted here its removal at the provider is left to the job, if the attempt in the call did not work. */
    public static readonly DELETION_DELAY_MS = 5 * 60_000;

    public constructor(private readonly queue: ProcessQueueService) {}

    /**
     * Queues the removal of what a provider reserved for a file being created,
     * in its own statement: it must outlive a process that stops before the
     * row is finished.
     *
     * @param file - The row of the file, with its library.
     * @param providerRef - What the provider reserved.
     * @returns The job, to cancel once the row is finished.
     */
    public async guardReservation(file: Pick<FileWithLibrary, "libraryId" | "uuid">, providerRef: string): Promise<ScheduledCleanup> {
        const details: ProviderObjectDetails = { libraryId: file.libraryId.toString(), providerRef, fileUuid: file.uuid };
        const job = await this.queue.enqueue(ProcessType.PROVIDER_ORPHAN_CLEANUP, details, { availableAt: await DatabaseClock.after(ProviderCleanup.RESERVATION_MS) });

        return { id: job.id!, details };
    }

    /**
     * Queues the removal at their provider of files deleted here, in the
     * transaction that deletes them.
     *
     * @param files - The files, with where their provider keeps them.
     * @returns The jobs, one per file, to cancel once the provider removed them.
     */
    public async scheduleDeletions(files: readonly Pick<FileWithLibrary, "libraryId" | "uuid" | "providerRef">[]): Promise<ScheduledCleanup[]> {
        if (files.length === 0) return [];

        const availableAt = await DatabaseClock.after(ProviderCleanup.DELETION_DELAY_MS);
        const jobs: ScheduledCleanup[] = [];

        for (const file of files) {
            const details: ProviderObjectDetails = { libraryId: file.libraryId.toString(), providerRef: file.providerRef, fileUuid: file.uuid };
            const job = await this.queue.enqueue(ProcessType.PROVIDER_OBJECT_DELETION, details, { availableAt });

            jobs.push({ id: job.id!, details });
        }

        return jobs;
    }

    /**
     * Cancels jobs whose work is done or no longer wanted, in the transaction
     * open when there is one, and releases their identity.
     *
     * @param jobs - The jobs.
     * @param reason - Why, written on each row.
     */
    public async cancel(jobs: readonly ScheduledCleanup[], reason: string): Promise<void> {
        await this.queue.saveResults(jobs.map((job) => ({ id: job.id, status: ProcessStatus.CANCELED, attempts: 0, lastError: null, details: { ...job.details, skippedReason: reason } })));
    }
}
