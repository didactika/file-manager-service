import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ProcessStatus, ProcessType, type ProcessQueue } from "@prisma/client";
import { runTransaction } from "../../database/transaction-context";
import { ReadAttachmentRunner } from "../attachments/read-attachment.runner";
import { StoreAttachmentRunner } from "../attachments/store-attachment.runner";
import { EventOutbox } from "../events/event-outbox";
import { IssueReadGrantRunner } from "../grants/issue-read-grant.runner";
import { RevokeReadGrantRunner } from "../grants/revoke-read-grant.runner";
import { OrderAnswers } from "../orders/order-answers";
import { ProviderCallDeadline } from "../providers/core/provider-call-deadline";
import { ProcessQueueService } from "../queue/process-queue.service";
import { RoutedWorker } from "../queue/routed.worker";
import { TasksService } from "../tasks/tasks.service";
import { BatchRunner } from "./runners/batch.runner";
import { LibrarySyncPageRunner } from "./runners/library-sync-page.runner";
import { LibrarySyncScheduler } from "./library-sync.scheduler";
import { LibrarySyncRunner } from "./runners/library-sync.runner";
import { ProviderNotificationRunner } from "./runners/provider-notification.runner";
import { ProviderObjectRemovalRunner } from "./runners/provider-object-removal.runner";
import { RetentionRunner } from "./runners/retention.runner";
import { UploadVerificationRunner } from "./runners/upload-verification.runner";
import { UndeliverableAnswers } from "./undeliverable-answers";
import type { FileManagerEvent } from "../../types/events/event.types";
import type { OrderJobDetails, ReadAttachmentDetails, RetentionCleanupDetails, RevokeReadGrantDetails, StoreAttachmentDetails } from "../../types/queue/process-details.types";
import type { ProcessOutcome, ProcessRoutes, ProcessUpdate } from "../../types/queue/process-queue.types";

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
 * batches, retention, the removals at the providers of what no file owns and
 * the orders taken from the bus, each type with its share of
 * `WORKER_CONCURRENCY`.
 *
 * A job that ends in FAILED publishes `notification_generated` in the same
 * transaction that records the failure, and closes its task when it has one.
 *
 * Every job may run `JOB_MAX_RUNTIME_MS`, whatever its kind: past it the
 * queue gives the run up as a failed attempt and aborts its signal, and every
 * call to a provider the job makes listens to that signal, so that no job
 * holds its slot on a provider that stopped answering. Once a minute, whichever replica claims it, the worker starts the
 * synchronisations that are due; and it raises a notice for each answer to an
 * order that keeps coming back from the broker.
 *
 * Each route names the kinds its runs may queue (`feeds`), which the worker
 * looks for again as soon as one ends instead of at its next look at the
 * queue.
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

    private readonly maxRuntimeMs: number;

    public constructor(
        queue: ProcessQueueService,
        private readonly config: ConfigService,
        private readonly outbox: EventOutbox,
        private readonly tasks: TasksService,
        private readonly answers: OrderAnswers,
        private readonly scheduler: LibrarySyncScheduler,
        private readonly undeliverable: UndeliverableAnswers,
        notification: ProviderNotificationRunner,
        verification: UploadVerificationRunner,
        sync: LibrarySyncRunner,
        syncPage: LibrarySyncPageRunner,
        batch: BatchRunner,
        retention: RetentionRunner,
        grant: IssueReadGrantRunner,
        attachment: StoreAttachmentRunner,
        reading: ReadAttachmentRunner,
        revocation: RevokeReadGrantRunner,
        removal: ProviderObjectRemovalRunner,
    ) {
        super(queue);

        const concurrency = config.getOrThrow<number>("WORKER_CONCURRENCY");
        const share = (part: number): number => Math.max(1, Math.round(concurrency * part));

        this.maxAttempts = config.getOrThrow<number>("WORKER_MAX_ATTEMPTS");
        this.maxRuntimeMs = config.getOrThrow<number>("JOB_MAX_RUNTIME_MS");
        this.minIntervalMs = config.getOrThrow<number>("WORKER_POLL_MIN_MS");
        this.maxIntervalMs = config.getOrThrow<number>("WORKER_POLL_MAX_MS");
        this.routes = {
            [ProcessType.PROVIDER_NOTIFICATION]: { runner: notification, concurrency: share(0.4) },
            [ProcessType.UPLOAD_VERIFICATION]: { runner: verification, concurrency: share(0.3) },
            [ProcessType.LIBRARY_SYNC]: { runner: sync, concurrency: 1, feeds: [ProcessType.LIBRARY_SYNC_PAGE] },
            [ProcessType.LIBRARY_SYNC_PAGE]: { runner: syncPage, concurrency: share(0.2) },
            [ProcessType.BATCH_UPDATE]: { runner: batch, concurrency: 1 },
            [ProcessType.BATCH_DELETE]: { runner: batch, concurrency: 1 },
            [ProcessType.RETENTION_CLEANUP]: { runner: retention, concurrency: 1, feeds: [ProcessType.UPLOAD_VERIFICATION] },
            [ProcessType.ISSUE_READ_GRANT]: { runner: grant, concurrency: share(0.2) },
            [ProcessType.STORE_ATTACHMENT]: { runner: attachment, concurrency: share(0.2) },
            [ProcessType.READ_ATTACHMENT]: { runner: reading, concurrency: share(0.2) },
            [ProcessType.REVOKE_READ_GRANT]: { runner: revocation, concurrency: share(0.1) },
            [ProcessType.PROVIDER_ORPHAN_CLEANUP]: { runner: removal.for(ProcessType.PROVIDER_ORPHAN_CLEANUP), concurrency: share(0.1) },
            [ProcessType.PROVIDER_OBJECT_DELETION]: { runner: removal.for(ProcessType.PROVIDER_OBJECT_DELETION), concurrency: share(0.1) },
        };
    }

    /**
     * How long a job may wait for what it needs. The check of an upload, and
     * an order for a grant of a file still arriving, wait as long as the
     * content may take to arrive, `UPLOAD_VERIFICATION_MAX_HOURS`, and an hour
     * more for the provider to prepare it; any other job, the default.
     *
     * @param type - The kind of work.
     * @returns Milliseconds, or null for no ceiling.
     */
    protected override maxWaitMsFor(type: ProcessType): number | null {
        if (type === ProcessType.UPLOAD_VERIFICATION || type === ProcessType.ISSUE_READ_GRANT) return (this.config.getOrThrow<number>("UPLOAD_VERIFICATION_MAX_HOURS") + 1) * 3_600_000;

        return super.maxWaitMsFor(type);
    }

    /**
     * How long one run of a job may take: `JOB_MAX_RUNTIME_MS` for every kind.
     * A single limit is enough: the jobs that wait (upload checks, orders for
     * files still arriving) return between their looks instead of running, and
     * the long work is split into pages and chunks that each fit in it.
     *
     * @param _type - The kind of work.
     * @returns Milliseconds.
     */
    protected override maxRuntimeMsFor(_type: ProcessType): number {
        return this.maxRuntimeMs;
    }

    /**
     * Runs a job with its provider calls under its signal, which the queue
     * aborts when the run passes its maximum runtime.
     *
     * @param process - The job.
     * @param signal - The signal of the run.
     * @returns How it went.
     */
    protected override async runOne(process: ProcessQueue, signal: AbortSignal): Promise<ProcessOutcome> {
        return await ProviderCallDeadline.under(signal, async () => await super.runOne(process, signal));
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

            if (typeof details.taskUuid === "string") await this.tasks.finish(details.taskUuid, { status: "failed", reason: "retries_exhausted" });
            await this.answerExhausted(process);
        });
    }

    /**
     * Answers an order whose job ran out of attempts, so that its requester
     * does not wait for ever: `read_grant_refused`, `attachment_refused`,
     * `attachment_read_refused` or `read_grant_revocation_refused` with
     * `retries_exhausted`, which may be asked again later.
     *
     * @param process - The job that failed.
     */
    private async answerExhausted(process: ProcessQueue): Promise<void> {
        const refusal = FileManagerWorker.exhausted(process);

        if (!refusal) return;

        const { orderUuid } = process.details as unknown as OrderJobDetails;

        if (await this.answers.answered(orderUuid)) return;

        await this.answers.answer(orderUuid, refusal);
    }

    /**
     * The refusal that answers an order whose job ran out of attempts.
     *
     * @param process - The job that failed.
     * @returns The refusal of its order, or nothing when the job is not an order.
     */
    private static exhausted(process: ProcessQueue): FileManagerEvent | undefined {
        const details = process.details as unknown as OrderJobDetails;
        const failure = { reason_code: "retries_exhausted" as const, message: "The file manager could not complete the order after several attempts.", retryable: true };

        switch (process.type) {
            case ProcessType.ISSUE_READ_GRANT:
                return { name: "read_grant_refused", body: { ...OrderAnswers.originOf(details), file: { uuid: details.fileUuid }, failure } };
            case ProcessType.STORE_ATTACHMENT: {
                const { kind, key } = (details as StoreAttachmentDetails).attachment;

                return { name: "attachment_refused", body: { ...OrderAnswers.originOf(details), file: { uuid: details.fileUuid }, attachment: { kind, key }, failure } };
            }
            case ProcessType.READ_ATTACHMENT:
                return { name: "attachment_read_refused", body: { ...OrderAnswers.originOf(details), file: { uuid: details.fileUuid }, attachment: (details as ReadAttachmentDetails).attachment, failure } };
            case ProcessType.REVOKE_READ_GRANT:
                return { name: "read_grant_revocation_refused", body: { ...OrderAnswers.originOf(details), grants: (details as unknown as RevokeReadGrantDetails).grantUuids.map((uuid) => ({ uuid })), failure } };
            default:
                return undefined;
        }
    }

    /**
     * Queues the retention jobs once per `RETENTION_INTERVAL_MS`, and once a
     * minute starts the library synchronisations that are due and raises the
     * notices of the answers nobody takes.
     */
    protected override async onIdle(): Promise<void> {
        if (Date.now() - this.lastScheduleAt >= 60_000) {
            this.lastScheduleAt = Date.now();

            if (this.scheduler.enabled) await this.scheduler.startDueOncePerMinute();

            await this.undeliverable.raise();
        }

        const every = this.config.getOrThrow<number>("RETENTION_INTERVAL_MS");

        if (Date.now() - this.lastRetentionAt < every) return;

        this.lastRetentionAt = Date.now();

        await this.queue.enqueueMany(ProcessType.RETENTION_CLEANUP, RETENTION_TARGETS.map((target) => ({ target })));
    }
}
