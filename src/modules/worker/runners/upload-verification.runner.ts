import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ProcessQueue } from "@prisma/client";
import DatabaseClock from "../../../database/database-clock";
import { PrismaService } from "../../../database/prisma.service";
import { FileStateService } from "../../files/file-state.service";
import { FilesService } from "../../files/files.service";
import { LibraryResolver } from "../../libraries/library.resolver";
import UploadVerificationSchedule from "../upload-verification-schedule";
import type { UploadVerificationDetails } from "../../../types/queue/process-details.types";
import type { ProcessOutcome, ProcessRunner } from "../../../types/queue/process-queue.types";

/** How long a file may stay unreserved at its provider before its row is taken for one a creation left behind. */
const RESERVATION_MS = 10 * 60_000;

/**
 * Checks whether the content of a new file arrived at its provider, for
 * providers that send no notice or when a notice was lost. It looks every few
 * seconds while the file is new and less often as time passes, as
 * {@link UploadVerificationSchedule} says.
 *
 * A file whose content did not arrive by its `expires_at`, which is
 * `UPLOAD_VERIFICATION_MAX_HOURS` after its creation by the database clock,
 * becomes `expired` and `file_expired` is published, once what the provider
 * reserved for it is removed. A file the provider is still preparing is
 * looked at until its provider says it is ready or failed; a failure is final
 * and is not tried again. This job is also what removes the row of a file
 * whose creation stopped before its provider reserved it.
 */
@Injectable()
export class UploadVerificationRunner implements ProcessRunner {
    private readonly logger = new Logger(UploadVerificationRunner.name);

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
        if (file.status === "available" || file.status === "failed" || file.status === "expired") return { id: process.id, result: "succeeded", reason: `already ${file.status}` };

        const now = await DatabaseClock.now(this.prisma);
        const elapsedMs = now.getTime() - file.createdAt.getTime();

        if (FilesService.isPlaceholder(file)) {
            if (elapsedMs < RESERVATION_MS) return { id: process.id, result: "notYet", reason: "the provider is reserving the file", newDetails: details, retryAfterMs: RESERVATION_MS };

            await this.prisma.file.deleteMany({ where: { id: file.id } });
            this.logger.warn(`Removed the file ${file.uuid}, whose creation stopped before its provider reserved it`);

            return { id: process.id, result: "succeeded", reason: "removed a creation that did not finish" };
        }

        const library = await this.resolver.openRow(file.library);

        if (file.status === "pending_upload" && file.expiresAt && file.expiresAt <= now) {
            await library.provider.remove(library.context, file.providerRef);

            const expired = await this.state.expire(file);

            return { id: process.id, result: "succeeded", reason: expired ? "the content did not arrive in time" : "the file moved meanwhile" };
        }

        const outcome = await this.state.apply(library, file, await library.provider.stat(library.context, file.providerRef));

        if (outcome === "available" || outcome === "gone" || outcome === "failed") return { id: process.id, result: "succeeded", reason: outcome };

        const intervalMs = this.config.getOrThrow<number>("UPLOAD_VERIFICATION_INTERVAL_MS");
        const untilExpiry = file.expiresAt && file.status === "pending_upload" ? Math.max(intervalMs, file.expiresAt.getTime() - now.getTime()) : Number.MAX_SAFE_INTEGER;

        return {
            id: process.id,
            result: "notYet",
            reason: outcome === "processing" || file.status === "processing" ? "the provider is preparing the content" : "the content has not arrived yet",
            newDetails: { ...details, checks: (details.checks ?? 0) + 1 },
            retryAfterMs: Math.min(UploadVerificationSchedule.delayMs(elapsedMs, intervalMs), untilExpiry),
        };
    }
}
