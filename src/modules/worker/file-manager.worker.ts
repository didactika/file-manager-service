import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ProcessStatus, ProcessType, type ProcessQueue } from "@prisma/client";
import { runTransaction } from "../../database/transaction-context";
import { StoreAttachmentRunner } from "../attachments/store-attachment.runner";
import { EventOutbox } from "../events/event-outbox";
import { IssueReadGrantRunner } from "../grants/issue-read-grant.runner";
import { OrderAnswers } from "../orders/order-answers";
import { ProcessQueueService } from "../queue/process-queue.service";
import { RoutedWorker } from "../queue/routed.worker";
import { TasksService } from "../tasks/tasks.service";
import { BatchRunner } from "./runners/batch.runner";
import { LibrarySyncPageRunner } from "./runners/library-sync-page.runner";
import { LibrarySyncScheduler } from "./library-sync.scheduler";
import { LibrarySyncRunner } from "./runners/library-sync.runner";
import { ProviderNotificationRunner } from "./runners/provider-notification.runner";
import { RetentionRunner } from "./runners/retention.runner";
import { UploadVerificationRunner } from "./runners/upload-verification.runner";
import type { IssueReadGrantDetails, RetentionCleanupDetails, StoreAttachmentDetails } from "../../types/queue/process-details.types";
import type { ProcessRoutes, ProcessUpdate } from "../../types/queue/process-queue.types";

const RETENTION_TARGETS: readonly RetentionCleanupDetails["target"][] = [
    "finished_job",
    "failed_job",
    "provider_call",
    "audit_entry",
    "message",
    "received_message",
    "metric",
    "deleted_record",
    "task",
    "grant",
    "upload",
];

/**
 * The background worker: provider notices, upload checks, synchronisations,
 * batches, retention and the orders taken from the bus, each type with its
 * share of `WORKER_CONCURRENCY`.
 *
 * A job that ends in FAILED publishes `notification_generated` in the same
 * transaction that records the failure, and closes its task when it has one.
 */
@Injectable()
export class FileManagerWorker extends RoutedWorker {
    protected readonly name = "file-manager-worker";

    protected readonly maxAttempts: number;

    protected readonly minIntervalMs: number;

    protected readonly maxIntervalMs: number;

    protected override readonly maxWaits = 400;

    protected readonly routes: ProcessRoutes;

    private lastRetentionAt = 0;

    private lastScheduleAt = 0;

    public constructor(
        queue: ProcessQueueService,
        private readonly config: ConfigService,
        private readonly outbox: EventOutbox,
        private readonly tasks: TasksService,
        private readonly answers: OrderAnswers,
        private readonly scheduler: LibrarySyncScheduler,
        notification: ProviderNotificationRunner,
        verification: UploadVerificationRunner,
        sync: LibrarySyncRunner,
        syncPage: LibrarySyncPageRunner,
        batch: BatchRunner,
        retention: RetentionRunner,
        grant: IssueReadGrantRunner,
        attachment: StoreAttachmentRunner,
    ) {
        super(queue);

        const concurrency = config.getOrThrow<number>("WORKER_CONCURRENCY");
        const share = (part: number): number => Math.max(1, Math.round(concurrency * part));

        this.maxAttempts = config.getOrThrow<number>("WORKER_MAX_ATTEMPTS");
        this.minIntervalMs = config.getOrThrow<number>("WORKER_POLL_MIN_MS");
        this.maxIntervalMs = config.getOrThrow<number>("WORKER_POLL_MAX_MS");
        this.routes = {
            [ProcessType.PROVIDER_NOTIFICATION]: { runner: notification, concurrency: share(0.4) },
            [ProcessType.UPLOAD_VERIFICATION]: { runner: verification, concurrency: share(0.3) },
            [ProcessType.LIBRARY_SYNC]: { runner: sync, concurrency: 1 },
            [ProcessType.LIBRARY_SYNC_PAGE]: { runner: syncPage, concurrency: share(0.2) },
            [ProcessType.BATCH_UPDATE]: { runner: batch, concurrency: 1 },
            [ProcessType.BATCH_DELETE]: { runner: batch, concurrency: 1 },
            [ProcessType.RETENTION_CLEANUP]: { runner: retention, concurrency: 1 },
            [ProcessType.ISSUE_READ_GRANT]: { runner: grant, concurrency: share(0.2) },
            [ProcessType.STORE_ATTACHMENT]: { runner: attachment, concurrency: share(0.2) },
        };
    }

    /**
     * Saves the outcome of a job; a failure also publishes its notice and closes
     * its task.
     *
     * @param process - The job.
     * @param update - Its outcome.
     */
    protected override async saveResult(process: ProcessQueue, update: ProcessUpdate): Promise<void> {
        if (update.status !== ProcessStatus.FAILED) {
            await super.saveResult(process, update);

            return;
        }

        const details = process.details as Record<string, unknown>;

        await runTransaction(async () => {
            await super.saveResult(process, update);
            await this.outbox.record([{
                name: "notification_generated",
                body: {
                    notification: {
                        kind: "file_manager_job_failed",
                        severity: "error",
                        details_version: 1,
                        details: {
                            job_type: process.type,
                            ...(typeof details.fileUuid === "string" ? { file_uuid: details.fileUuid } : {}),
                            ...(typeof details.taskUuid === "string" ? { task_uuid: details.taskUuid } : {}),
                            reason_code: "retries_exhausted",
                            attempts: update.attempts,
                        },
                    },
                },
            }]);

            if (typeof details.taskUuid === "string") await this.tasks.finish(details.taskUuid, "failed", { reason: "retries_exhausted" });
            await this.answerExhausted(process);
        });
    }

    /**
     * Answers an order whose job ran out of attempts, so that its requester
     * does not wait for ever: `read_grant_refused` or `attachment_refused`
     * with `retries_exhausted`, which may be asked again later.
     *
     * @param process - The job that failed.
     */
    private async answerExhausted(process: ProcessQueue): Promise<void> {
        if (process.type !== ProcessType.ISSUE_READ_GRANT && process.type !== ProcessType.STORE_ATTACHMENT) return;

        const details = process.details as unknown as IssueReadGrantDetails | StoreAttachmentDetails;

        if (await this.answers.answered(details.orderUuid)) return;

        const failure = { reason_code: "retries_exhausted" as const, message: "The file manager could not complete the order after several attempts.", retryable: true };
        const origin = OrderAnswers.originOf(details);

        await this.answers.answer(details.orderUuid, process.type === ProcessType.ISSUE_READ_GRANT
            ? { name: "read_grant_refused", body: { ...origin, file: { uuid: details.fileUuid }, failure } }
            : { name: "attachment_refused", body: { ...origin, file: { uuid: details.fileUuid }, attachment: { kind: (details as StoreAttachmentDetails).attachment.kind, key: (details as StoreAttachmentDetails).attachment.key }, failure } });
    }

    /**
     * Queues the retention jobs once per `RETENTION_INTERVAL_MS`, and once a
     * minute starts the library synchronisations that are due.
     */
    protected override async onIdle(): Promise<void> {
        if (this.scheduler.enabled && Date.now() - this.lastScheduleAt >= 60_000) {
            this.lastScheduleAt = Date.now();
            await this.scheduler.startDue();
        }

        const every = this.config.getOrThrow<number>("RETENTION_INTERVAL_MS");

        if (Date.now() - this.lastRetentionAt < every) return;

        this.lastRetentionAt = Date.now();

        await this.queue.enqueueMany(ProcessType.RETENTION_CLEANUP, RETENTION_TARGETS.map((target) => ({ target })));
    }
}
