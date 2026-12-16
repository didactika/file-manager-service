import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { ProcessStatus, ProcessType } from "@prisma/client";
import { PrismaService } from "../../src/database/prisma.service";
import { ReadAttachmentRunner } from "../../src/modules/attachments/read-attachment.runner";
import { StoreAttachmentRunner } from "../../src/modules/attachments/store-attachment.runner";
import { IssueReadGrantRunner } from "../../src/modules/grants/issue-read-grant.runner";
import { RevokeReadGrantRunner } from "../../src/modules/grants/revoke-read-grant.runner";
import { ProcessQueueService } from "../../src/modules/queue/process-queue.service";
import { BatchRunner } from "../../src/modules/worker/runners/batch.runner";
import { LibrarySyncPageRunner } from "../../src/modules/worker/runners/library-sync-page.runner";
import { LibrarySyncRunner } from "../../src/modules/worker/runners/library-sync.runner";
import { ProviderNotificationRunner } from "../../src/modules/worker/runners/provider-notification.runner";
import { ProviderObjectRemovalRunner } from "../../src/modules/worker/runners/provider-object-removal.runner";
import { RetentionRunner } from "../../src/modules/worker/runners/retention.runner";
import { UploadVerificationRunner } from "../../src/modules/worker/runners/upload-verification.runner";
import type { ProcessOutcome, ProcessRunner } from "../../src/types/queue/process-queue.types";

/**
 * Runs the queued jobs of the given types one by one, as the worker would,
 * until none is left; jobs that answer "not yet" stay queued. Lets a test see
 * the effect of the background work without waiting for the polling loop.
 *
 * @param app - The application.
 * @param types - The types to run; every type when omitted.
 * @returns The outcomes, in order.
 */
export async function drainQueue(app: NestFastifyApplication, types?: readonly ProcessType[]): Promise<ProcessOutcome[]> {
    const prisma = app.get(PrismaService);
    const runners: Record<ProcessType, ProcessRunner> = {
        [ProcessType.PROVIDER_NOTIFICATION]: app.get(ProviderNotificationRunner),
        [ProcessType.UPLOAD_VERIFICATION]: app.get(UploadVerificationRunner),
        [ProcessType.LIBRARY_SYNC]: app.get(LibrarySyncRunner),
        [ProcessType.LIBRARY_SYNC_PAGE]: app.get(LibrarySyncPageRunner),
        [ProcessType.BATCH_UPDATE]: app.get(BatchRunner),
        [ProcessType.BATCH_DELETE]: app.get(BatchRunner),
        [ProcessType.RETENTION_CLEANUP]: app.get(RetentionRunner),
        [ProcessType.ISSUE_READ_GRANT]: app.get(IssueReadGrantRunner),
        [ProcessType.STORE_ATTACHMENT]: app.get(StoreAttachmentRunner),
        [ProcessType.READ_ATTACHMENT]: app.get(ReadAttachmentRunner),
        [ProcessType.REVOKE_READ_GRANT]: app.get(RevokeReadGrantRunner),
        [ProcessType.PROVIDER_ORPHAN_CLEANUP]: app.get(ProviderObjectRemovalRunner).for(ProcessType.PROVIDER_ORPHAN_CLEANUP),
        [ProcessType.PROVIDER_OBJECT_DELETION]: app.get(ProviderObjectRemovalRunner).for(ProcessType.PROVIDER_OBJECT_DELETION),
    };
    const outcomes: ProcessOutcome[] = [];
    const waiting = new Set<number>();

    for (;;) {
        const job = await prisma.processQueue.findFirst({
            where: { status: ProcessStatus.PENDING, ...(types ? { type: { in: [...types] } } : {}), id: { notIn: [...waiting] } },
            orderBy: { id: "asc" },
        });

        if (!job) return outcomes;

        const outcome = await runners[job.type].run(job);

        outcomes.push(outcome);

        if (outcome.result === "notYet") {
            waiting.add(job.id);
            continue;
        }

        const status = outcome.result === "succeeded" ? ProcessStatus.COMPLETED : outcome.result === "skipped" ? ProcessStatus.SKIPPED : outcome.result === "canceled" ? ProcessStatus.CANCELED : ProcessStatus.FAILED;

        await app.get(ProcessQueueService).saveResults([{ id: job.id, status, attempts: job.attempts + 1 }]);
    }
}
