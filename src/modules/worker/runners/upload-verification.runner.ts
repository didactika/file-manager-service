import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ProcessQueue } from "@prisma/client";
import { PrismaService } from "../../../database/prisma.service";
import { FileStateService } from "../../files/file-state.service";
import { LibraryResolver } from "../../libraries/library.resolver";
import UploadVerificationSchedule from "../upload-verification-schedule";
import type { UploadVerificationDetails } from "../../../types/queue/process-details.types";
import type { ProcessOutcome, ProcessRunner } from "../../../types/queue/process-queue.types";

/**
 * Checks whether the content of a new file arrived at its provider, for
 * providers that send no notice or when a notice was lost. It looks every few
 * seconds while the file is new and less often as time passes, as
 * {@link UploadVerificationSchedule} says, and gives up after
 * `UPLOAD_VERIFICATION_MAX_HOURS`; the file stays pending.
 */
@Injectable()
export class UploadVerificationRunner implements ProcessRunner {
    public constructor(
        private readonly config: ConfigService,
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
        const details = process.details as unknown as UploadVerificationDetails;
        const file = await this.prisma.file.findUnique({ where: { uuid: details.fileUuid }, include: { library: true } });

        if (!file) return { id: process.id, result: "skipped", reason: "the file was deleted" };
        if (file.status === "available") return { id: process.id, result: "succeeded", reason: "already available" };

        const library = await this.resolver.openRow(file.library);
        const outcome = await this.state.apply(library, file, await library.provider.stat(library.context, file.providerRef));

        if (outcome === "available" || outcome === "gone") return { id: process.id, result: "succeeded", reason: outcome };
        if (outcome === "failed") return { id: process.id, result: "failed", reason: "the provider could not process the content", error: new Error("The provider could not process the content") };

        const elapsedMs = Date.now() - Date.parse(details.since);
        const hours = elapsedMs / 3_600_000;

        if (hours >= this.config.getOrThrow<number>("UPLOAD_VERIFICATION_MAX_HOURS")) {
            return { id: process.id, result: "skipped", reason: "the content did not arrive in time" };
        }

        return {
            id: process.id,
            result: "notYet",
            reason: "the content has not arrived yet",
            newDetails: { ...details, checks: (details.checks ?? 0) + 1 },
            retryAfterMs: UploadVerificationSchedule.delayMs(elapsedMs, this.config.getOrThrow<number>("UPLOAD_VERIFICATION_INTERVAL_MS")),
        };
    }
}
