import { Injectable } from "@nestjs/common";
import type { ProcessQueue } from "@prisma/client";
import { PrismaService } from "../../../database/prisma.service";
import { FileStateService } from "../../files/file-state.service";
import { LibraryResolver } from "../../libraries/library.resolver";
import type { ProviderNotificationDetails } from "../../../types/queue/process-details.types";
import type { ProcessOutcome, ProcessRunner } from "../../../types/queue/process-queue.types";

/**
 * A signed notice of a provider: reads the state of the file it names and
 * applies it. A notice about a file the service does not know is left to a
 * synchronisation; one about a deleted file is ignored.
 */
@Injectable()
export class ProviderNotificationRunner implements ProcessRunner {
    public constructor(
        private readonly prisma: PrismaService,
        private readonly resolver: LibraryResolver,
        private readonly state: FileStateService,
    ) {}

    /**
     * Runs the job.
     *
     * @param process - The job.
     * @returns How it went.
     */
    public async run(process: ProcessQueue): Promise<ProcessOutcome> {
        const details = process.details as unknown as ProviderNotificationDetails;
        const library = await this.resolver.openById(BigInt(details.libraryId));

        if (!library) return { id: process.id, result: "skipped", reason: "the library was removed" };

        const file = await this.prisma.file.findUnique({ where: { libraryId_providerRef: { libraryId: library.row.id, providerRef: details.providerRef } }, include: { library: true } });

        if (!file) return { id: process.id, result: "skipped", reason: "the file is not known here; a synchronisation adopts it" };

        const outcome = await this.state.apply(library, file, await library.provider.stat(library.context, file.providerRef));

        return { id: process.id, result: "succeeded", reason: outcome };
    }
}
