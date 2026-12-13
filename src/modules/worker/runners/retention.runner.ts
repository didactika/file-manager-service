import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma, type ProcessQueue } from "@prisma/client";
import { PrismaService } from "../../../database/prisma.service";
import type { RetentionCleanupDetails } from "../../../types/queue/process-details.types";
import type { ProcessOutcome, ProcessRunner } from "../../../types/queue/process-queue.types";

const BATCH = 5000;

/**
 * Deletes what has passed its retention, one target per job, in batches so that
 * no statement holds a large lock: finished jobs, provider calls, audit lines,
 * published messages, received messages already handled, metrics, marks of
 * deleted files, finished tasks, expired grants and expired uploads.
 */
@Injectable()
export class RetentionRunner implements ProcessRunner {
    public constructor(
        private readonly config: ConfigService,
        private readonly prisma: PrismaService,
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

        for (;;) {
            const count = await this.prisma.$executeRaw(this.statement(target));

            removed += count;

            if (count < BATCH) break;
        }

        return { id: process.id, result: "succeeded", reason: `${removed} rows removed` };
    }

    /**
     * The statement that deletes one batch of a target. Raw SQL because Prisma
     * cannot limit a deletion, and an unlimited one on a large table would hold
     * its lock for minutes; every name is schema-qualified.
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
                return Prisma.sql`DELETE FROM "operations"."webservice_log" WHERE "id" IN (SELECT "id" FROM "operations"."webservice_log" WHERE "created_at" < ${days("RETENTION_PROVIDER_CALL_DAYS")} LIMIT ${BATCH})`;
            case "audit_entry":
                return Prisma.sql`DELETE FROM "operations"."audit_log" WHERE "id" IN (SELECT "id" FROM "operations"."audit_log" WHERE "created_at" < ${days("RETENTION_AUDIT_DAYS")} LIMIT ${BATCH})`;
            case "message":
                return Prisma.sql`DELETE FROM "resilientmq"."outbox_events" WHERE "id" IN (SELECT "id" FROM "resilientmq"."outbox_events" WHERE "status" = 'PUBLISHED' AND "createdAt" < ${days("RETENTION_MESSAGE_DAYS")} LIMIT ${BATCH})`;
            case "received_message":
                return Prisma.sql`DELETE FROM "resilientmq"."inbox_events" WHERE "id" IN (SELECT "id" FROM "resilientmq"."inbox_events" WHERE "status" = 'DONE' AND "createdAt" < ${days("RETENTION_MESSAGE_DAYS")} LIMIT ${BATCH})`;
            case "metric":
                return Prisma.sql`DELETE FROM "resilientmq"."metric_events" WHERE "id" IN (SELECT "id" FROM "resilientmq"."metric_events" WHERE "createdAt" < ${days("RETENTION_METRIC_DAYS")} LIMIT ${BATCH})`;
            case "deleted_record":
                return Prisma.sql`DELETE FROM "operations"."deleted_record" WHERE "id" IN (SELECT "id" FROM "operations"."deleted_record" WHERE "deleted_at" < ${days("RETENTION_DELETED_RECORD_DAYS")} LIMIT ${BATCH})`;
            case "task":
                return Prisma.sql`DELETE FROM "file_manager"."task" WHERE "id" IN (SELECT "id" FROM "file_manager"."task" WHERE "finished_at" < ${days("RETENTION_TASK_DAYS")} LIMIT ${BATCH})`;
            case "grant":
                return Prisma.sql`DELETE FROM "file_manager"."access_grant" WHERE "id" IN (SELECT "id" FROM "file_manager"."access_grant" WHERE COALESCE("revoked_at", "expires_at") < ${days("RETENTION_GRANT_DAYS")} LIMIT ${BATCH})`;
            case "upload":
                return Prisma.sql`DELETE FROM "file_manager"."upload" WHERE "id" IN (SELECT "id" FROM "file_manager"."upload" WHERE "expires_at" < now() LIMIT ${BATCH})`;
        }
    }
}
