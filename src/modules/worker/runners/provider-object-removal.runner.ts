import { Injectable } from "@nestjs/common";
import { ProcessType, type ProcessQueue } from "@prisma/client";
import { runTransaction } from "../../../database/transaction-context";
import { FilesService } from "../../files/files.service";
import { LibraryResolver } from "../../libraries/library.resolver";
import type { ProviderObjectDetails } from "../../../types/queue/process-details.types";
import type { ProcessOutcome, ProcessRunner } from "../../../types/queue/process-queue.types";

/**
 * Removes at a provider something no file owns: what was reserved for a file
 * whose creation never finished (`PROVIDER_ORPHAN_CLEANUP`), or the content of
 * a file deleted here whose removal at the provider did not happen at once
 * (`PROVIDER_OBJECT_DELETION`).
 *
 * Nothing is removed that a file owns: a file finished meanwhile, or another
 * file that took the same place at the provider, cancels the job. The row a
 * creation left unfinished is removed first, under a lock, so that a creation
 * still finishing it fails and undoes itself instead of finishing a file whose
 * content is gone. A provider that fails is tried again with the backoff of
 * the worker; once the attempts run out the job fails and raises
 * `notification_generated`. Removing what the provider no longer has is not an
 * error, so running the job twice is harmless.
 */
@Injectable()
export class ProviderObjectRemovalRunner {
    public constructor(private readonly resolver: LibraryResolver) {}

    /**
     * The runner of one of the two kinds.
     *
     * @param type - `PROVIDER_ORPHAN_CLEANUP` or `PROVIDER_OBJECT_DELETION`.
     * @returns The runner.
     */
    public for(type: typeof ProcessType.PROVIDER_ORPHAN_CLEANUP | typeof ProcessType.PROVIDER_OBJECT_DELETION): ProcessRunner {
        return { run: async (process) => await this.run(process, type) };
    }

    /**
     * Runs the job.
     *
     * @param process - The job.
     * @param type - Its kind.
     * @returns How it went.
     */
    private async run(process: ProcessQueue, type: ProcessType): Promise<ProcessOutcome> {
        const details = process.details as unknown as ProviderObjectDetails;
        const library = await this.resolver.openById(BigInt(details.libraryId));

        if (!library) return { id: process.id, result: "skipped", reason: "the library was removed" };

        const owner = await this.release(library.row.id, details, type === ProcessType.PROVIDER_ORPHAN_CLEANUP);

        if (owner) return { id: process.id, result: "canceled", reason: owner === details.fileUuid ? "the file was finished" : `the file ${owner} owns it now` };

        await library.provider.remove(library.context, details.providerRef);

        return { id: process.id, result: "succeeded", reason: "removed at the provider" };
    }

    /**
     * Whether a file owns what the job would remove, and, for a creation that
     * never finished, removes the row it left.
     *
     * Raw SQL for correctness: the row of the file is locked while it is
     * checked and removed, so that a creation finishing it at the same time
     * waits, then fails to finish a row that is gone.
     *
     * @param libraryId - The internal id of the library.
     * @param details - The job.
     * @param orphan - Whether it is the cleanup of a creation.
     * @returns The `uuid` of the file that owns it, or null when none does.
     */
    private async release(libraryId: bigint, details: ProviderObjectDetails, orphan: boolean): Promise<string | null> {
        return await runTransaction(async (tx) => {
            const rows = await tx.$queryRaw<{ uuid: string; providerRef: string }[]>`
                SELECT "uuid"::text AS "uuid", "provider_ref" AS "providerRef"
                FROM "file_manager"."file"
                WHERE ("uuid" = ${details.fileUuid}::uuid OR ("library_id" = ${libraryId} AND "provider_ref" = ${details.providerRef}))
                FOR UPDATE`;
            const owner = rows.find((row) => row.providerRef === details.providerRef);

            if (owner) return owner.uuid;

            if (orphan) await tx.file.deleteMany({ where: { uuid: details.fileUuid, providerRef: FilesService.placeholderOf(details.fileUuid) } });

            return null;
        });
    }
}
