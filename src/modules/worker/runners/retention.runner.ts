import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma, ProcessType, type ProcessQueue } from "@prisma/client";
import { PrismaService } from "../../../database/prisma.service";
import { ProcessQueueService } from "../../queue/process-queue.service";
import type { RetentionCleanupDetails } from "../../../types/queue/process-details.types";
import type { ProcessOutcome, ProcessRunner } from "../../../types/queue/process-queue.types";

const BATCH = 5000;

/**
 * Deletes what has passed its retention, one target per job, in batches so that
 * no statement holds a large lock: finished jobs, provider calls, audit lines
 * and counts of refused notices, published messages, received messages already
 * handled, the answers kept for orders, metrics, marks of deleted files once
 * they expire, finished tasks, expired grants and expired uploads.
 *
 * The `upload` target also queues the check of every upload whose time has
 * passed and that nothing checks any more, which expires it: files created
 * before checks expired them, or whose check gave up.
 */
@Injectable()
export class RetentionRunner implements ProcessRunner {
    public constructor(
        private readonly config: ConfigService,
        private readonly prisma: PrismaService,
        private readonly queue: ProcessQueueService,
    ) {}

    /**
     * Runs the job.
     *
     * @param process - The job.
     * @returns How it went, with how many rows went.
     */
    public async run(process: ProcessQueue): Promise<ProcessOutcome> {
        const { target } = process.details as unknown as RetentionCleanupDetails;
        let removed = 0;

        if (target === "upload") await this.checkOverdueUploads();

        for (const statement of this.statements(target)) {
            for (;;) {
                const count = await this.prisma.$executeRaw(statement);

                removed += count;

                if (count < BATCH) break;
            }
        }

        return { id: process.id, result: "succeeded", reason: `${removed} rows removed` };
    }

    /**
     * Queues the check of the uploads whose time has passed, so that each one
     * expires; one already queued is not queued again.
     *
     * Raw SQL for correctness: whether the time has passed is judged by the
     * database clock, through the index on status and expiry.
     */
    private async checkOverdueUploads(): Promise<void> {
        for (let after = 0n; ;) {
            const overdue = await this.prisma.$queryRaw<{ id: bigint; uuid: string; created_at: Date }[]>`
                SELECT "id", "uuid"::text AS "uuid", "created_at" FROM "file_manager"."file"
                WHERE "status" = 'pending_upload' AND "expires_at" <= now() AND "id" > ${after}
                ORDER BY "id" LIMIT ${BATCH}`;

            if (overdue.length === 0) return;

            await this.queue.enqueueMany(ProcessType.UPLOAD_VERIFICATION, overdue.map((file) => ({ fileUuid: file.uuid, since: file.created_at.toISOString() })));

            if (overdue.length < BATCH) return;

            after = overdue.at(-1)!.id;
        }
    }

    /**
     * The statements that each delete one batch of a target. Raw SQL because
     * Prisma cannot limit a deletion, and an unlimited one on a large table
     * would hold its lock for minutes; every name is schema-qualified.
     *
     * @param target - The target.
     * @returns The statements.
     */
    private statements(target: RetentionCleanupDetails["target"]): Prisma.Sql[] {
        return [this.statement(target), ...this.companions(target)];
    }

    /**
     * What a target also sweeps beside its own table.
     *
     * @param target - The target.
     * @returns The statements.
     */
    private companions(target: RetentionCleanupDetails["target"]): Prisma.Sql[] {
        const days = (name: string): Prisma.Sql => Prisma.sql`now() - make_interval(days => ${this.config.getOrThrow<number>(name)})`;

        if (target === "audit_entry") return [Prisma.sql`DELETE FROM "operations"."notice_rejection" WHERE "id" IN (SELECT "id" FROM "operations"."notice_rejection" WHERE "window_start" < ${days("RETENTION_AUDIT_DAYS")} LIMIT ${BATCH})`];
        if (target === "received_message") return [Prisma.sql`DELETE FROM "operations"."order_answer" WHERE "order_uuid" IN (SELECT "order_uuid" FROM "operations"."order_answer" WHERE "created_at" < ${days("RETENTION_FAILED_JOB_DAYS")} LIMIT ${BATCH})`];

        return [];
    }

    /**
     * The statement of the own table of a target.
     *
     * @param target - The target.
     * @returns The statement.
     */
    private statement(target: RetentionCleanupDetails["target"]): Prisma.Sql {
        const days = (name: string): Prisma.Sql => Prisma.sql`now() - make_interval(days => ${this.config.getOrThrow<number>(name)})`;

        switch (target) {
            case "finished_job":
                return Prisma.sql`DELETE FROM "operations"."process_queue" WHERE "id" IN (SELECT "id" FROM "operations"."process_queue" WHERE "status" IN ('COMPLETED', 'CANCELED', 'SKIPPED') AND "updated_at" < ${days("RETENTION_FINISHED_JOB_DAYS")} LIMIT ${BATCH})`;
            case "failed_job":
                return Prisma.sql`DELETE FROM "operations"."process_queue" WHERE "id" IN (SELECT "id" FROM "operations"."process_queue" WHERE "status" IN ('FAILED', 'MISSING_INFORMATION') AND "updated_at" < ${days("RETENTION_FAILED_JOB_DAYS")} LIMIT ${BATCH})`;
            case "provider_call":
                return Prisma.sql`DELETE FROM "operations"."provider_call" WHERE "id" IN (SELECT "id" FROM "operations"."provider_call" WHERE "created_at" < ${days("RETENTION_PROVIDER_CALL_DAYS")} LIMIT ${BATCH})`;
            case "audit_entry":
                return Prisma.sql`DELETE FROM "operations"."audit_log" WHERE "id" IN (SELECT "id" FROM "operations"."audit_log" WHERE "created_at" < ${days("RETENTION_AUDIT_DAYS")} LIMIT ${BATCH})`;
            case "message":
                return Prisma.sql`DELETE FROM "resilientmq"."outbox_events" WHERE "id" IN (SELECT "id" FROM "resilientmq"."outbox_events" WHERE "status" = 'PUBLISHED' AND "createdAt" < ${days("RETENTION_MESSAGE_DAYS")} LIMIT ${BATCH})`;
            case "received_message":
                return Prisma.sql`DELETE FROM "resilientmq"."inbox_events" WHERE "id" IN (SELECT "id" FROM "resilientmq"."inbox_events" WHERE "status" = 'DONE' AND "createdAt" < ${days("RETENTION_MESSAGE_DAYS")} LIMIT ${BATCH})`;
            case "metric":
                return Prisma.sql`DELETE FROM "resilientmq"."metric_events" WHERE "id" IN (SELECT "id" FROM "resilientmq"."metric_events" WHERE "createdAt" < ${days("RETENTION_METRIC_DAYS")} LIMIT ${BATCH})`;
            case "deleted_record":
                return Prisma.sql`DELETE FROM "operations"."deleted_record" WHERE "id" IN (SELECT "id" FROM "operations"."deleted_record" WHERE "expires_at" <= now() LIMIT ${BATCH})`;
            case "task":
                return Prisma.sql`DELETE FROM "file_manager"."task" WHERE "id" IN (SELECT "id" FROM "file_manager"."task" WHERE "finished_at" < ${days("RETENTION_TASK_DAYS")} LIMIT ${BATCH})`;
            case "grant":
                return Prisma.sql`DELETE FROM "file_manager"."access_grant" WHERE "id" IN (SELECT "id" FROM "file_manager"."access_grant" WHERE COALESCE("revoked_at", "expires_at") < ${days("RETENTION_GRANT_DAYS")} LIMIT ${BATCH})`;
            case "upload":
                return Prisma.sql`DELETE FROM "file_manager"."upload" WHERE "id" IN (SELECT "id" FROM "file_manager"."upload" WHERE "expires_at" < now() LIMIT ${BATCH})`;
        }
    }
}
