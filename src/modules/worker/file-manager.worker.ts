import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ProcessStatus, ProcessType, type ProcessQueue } from "@prisma/client";
import { runTransaction } from "../../database/transaction-context";
import { EventOutbox } from "../events/event-outbox";
import { ProcessQueueService } from "../queue/process-queue.service";
import { RoutedWorker } from "../queue/routed.worker";
import { TasksService } from "../tasks/tasks.service";
import { BatchRunner } from "./runners/batch.runner";
import { LibrarySyncPageRunner } from "./runners/library-sync-page.runner";
import { LibrarySyncRunner } from "./runners/library-sync.runner";
import { ProviderNotificationRunner } from "./runners/provider-notification.runner";
import { RetentionRunner } from "./runners/retention.runner";
import { UploadVerificationRunner } from "./runners/upload-verification.runner";
import type { RetentionCleanupDetails } from "../../types/queue/process-details.types";
import type { ProcessRoutes, ProcessUpdate } from "../../types/queue/process-queue.types";

const RETENTION_TARGETS: readonly RetentionCleanupDetails["target"][] = [
    "finished_job",
    "failed_job",
    "provider_call",
    "audit_entry",
    "message",
    "metric",
    "deleted_record",
    "task",
    "grant",
    "upload",
];

/**
 * The background worker: provider notices, upload checks, synchronisations,
 * batches and retention, each type with its share of `WORKER_CONCURRENCY`.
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

    public constructor(
        queue: ProcessQueueService,
        private readonly config: ConfigService,
        private readonly outbox: EventOutbox,
        private readonly tasks: TasksService,
        notification: ProviderNotificationRunner,
        verification: UploadVerificationRunner,
        sync: LibrarySyncRunner,
        syncPage: LibrarySyncPageRunner,
        batch: BatchRunner,
        retention: RetentionRunner,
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
        });
    }

    /** Queues the retention jobs once per `RETENTION_INTERVAL_MS`. */
    protected override async onIdle(): Promise<void> {
        const every = this.config.getOrThrow<number>("RETENTION_INTERVAL_MS");

        if (Date.now() - this.lastRetentionAt < every) return;

        this.lastRetentionAt = Date.now();

        await this.queue.enqueueMany(ProcessType.RETENTION_CLEANUP, RETENTION_TARGETS.map((target) => ({ target })));
    }
}
