import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma, ProcessStatus } from "@prisma/client";
import DatabaseClock from "../../database/database-clock";
import { PrismaService } from "../../database/prisma.service";
import { AuditService } from "../audit/audit.service";
import { ProviderCallsService } from "../providers/core/provider-calls.service";

/** The statuses the queue is counted by: what waits, runs or failed. Finished work, most of the table, is left out, so the count reads the index of the statuses instead of the whole queue. */
const COUNTED: readonly ProcessStatus[] = [ProcessStatus.PENDING, ProcessStatus.PROCESSING, ProcessStatus.RETRYING, ProcessStatus.FAILED];

const WINDOW_SECONDS = 3600;

/** The audit results of a redemption refused because the grant no longer works. */
const REFUSED_REDEMPTIONS = ["grant_expired", "grant_revoked", "grant_exhausted", "grant_file_unavailable"] as const;

/**
 * What an operator needs to see without opening the database: the queue by type
 * and status, the figures of the messaging library, the calls to each provider
 * and the use of the read grants, over the last hour; and the audit lines and
 * provider call rows this process could not write and dropped, which are
 * written in batches on a best-effort basis.
 */
@Injectable()
export class OperationsService {
    public constructor(
        private readonly prisma: PrismaService,
        private readonly audit: AuditService,
        private readonly calls: ProviderCallsService,
        private readonly config: ConfigService,
    ) {}

    /**
     * The queue by type of job.
     *
     * @returns Counters per type, and how long the oldest pending job has waited.
     */
    public async queue(): Promise<{ types: Record<string, unknown>[] }> {
        const [rows, now] = await Promise.all([
            this.prisma.processQueue.groupBy({ by: ["type", "status"], where: { status: { in: [...COUNTED] } }, _count: { _all: true }, _min: { availableAt: true } }),
            DatabaseClock.now(this.prisma),
        ]);
        const types = new Map<string, { type: string; pending: number; processing: number; retrying: number; failed: number; oldest_pending_seconds: number }>();

        for (const row of rows) {
            const entry = types.get(row.type) ?? { type: row.type, pending: 0, processing: 0, retrying: 0, failed: 0, oldest_pending_seconds: 0 };

            if (row.status === ProcessStatus.PENDING) {
                entry.pending += row._count._all;
                entry.oldest_pending_seconds = row._min.availableAt ? Math.max(0, Math.round((now.getTime() - row._min.availableAt.getTime()) / 1000)) : 0;
            }

            if (row.status === ProcessStatus.PROCESSING) entry.processing += row._count._all;
            if (row.status === ProcessStatus.RETRYING) entry.retrying += row._count._all;
            if (row.status === ProcessStatus.FAILED) entry.failed += row._count._all;

            types.set(row.type, entry);
        }

        return { types: [...types.values()].sort((one, other) => one.type.localeCompare(other.type)) };
    }

    /**
     * The figures of the last hour. The provider calls are grouped in SQL,
     * because Prisma cannot average a number inside the JSON details of a
     * call. A refused redemption leaves no trace on the grant: the audit line
     * written where it is refused is what counts it.
     *
     * @returns Messaging, queue, provider calls and grants.
     */
    public async metrics(): Promise<Record<string, unknown>> {
        const since = await DatabaseClock.after(-WINDOW_SECONDS * 1000, this.prisma);
        const [metricRows, queue, calls, grants, refused] = await Promise.all([
            this.prisma.resilientMqMetricEvent.groupBy({ by: ["name"], where: { namespace: this.config.getOrThrow<string>("EVENT_NAMESPACE"), timestamp: { gte: since } }, _count: { _all: true } }),
            this.queue(),
            this.prisma.$queryRaw<{ provider: string; total: bigint; failed: bigint; average_ms: number | null }[]>(Prisma.sql`
                SELECT "provider",
                       count(*) AS "total",
                       count(*) FILTER (WHERE "status" = 'failed') AS "failed",
                       avg(("details"->>'durationMs')::numeric)::float AS "average_ms"
                FROM "operations"."provider_call"
                WHERE "created_at" >= ${since}
                GROUP BY 1
                ORDER BY 1`),
            this.prisma.accessGrant.aggregate({ where: { createdAt: { gte: since } }, _count: { _all: true }, _sum: { uses: true } }),
            this.prisma.auditLog.count({ where: { createdAt: { gte: since }, action: "redeem_grant", result: { in: [...REFUSED_REDEMPTIONS] } } }),
        ]);
        const metric = (names: string[]): number => metricRows.filter((row) => names.some((name) => row.name.includes(name))).reduce((sum, row) => sum + row._count._all, 0);

        return {
            messaging: {
                window_seconds: WINDOW_SECONDS,
                published: metric(["published", "publish_success"]),
                consumed: metric(["consumed", "processed"]),
                retried: metric(["retry", "retried"]),
                dead_lettered: metric(["dead"]),
                reconnections: metric(["reconnect"]),
            },
            queue: {
                pending: queue.types.reduce((sum, one) => sum + Number(one.pending), 0),
                processing: queue.types.reduce((sum, one) => sum + Number(one.processing), 0),
                failed: queue.types.reduce((sum, one) => sum + Number(one.failed), 0),
            },
            provider_calls: calls.map((row) => ({ provider: row.provider, total: Number(row.total), failed: Number(row.failed), average_ms: Math.round(row.average_ms ?? 0) })),
            grants: { created: grants._count._all, redeemed: grants._sum.uses ?? 0, refused },
            dropped: { audit_lines: this.audit.dropped, provider_call_rows: this.calls.dropped },
        };
    }

    /**
     * The figures of the last hour in the text format of Prometheus.
     *
     * @returns The text.
     */
    public async prometheus(): Promise<string> {
        const metrics = await this.metrics();
        const lines: string[] = [];
        const messaging = metrics.messaging as Record<string, number>;
        const queue = metrics.queue as Record<string, number>;

        for (const [name, value] of Object.entries(messaging)) if (name !== "window_seconds") lines.push(`file_manager_messages_${name}_last_hour ${value}`);
        for (const [name, value] of Object.entries(queue)) lines.push(`file_manager_queue_${name} ${value}`);

        for (const call of metrics.provider_calls as { provider: string; total: number; failed: number; average_ms: number }[]) {
            lines.push(`file_manager_provider_calls_last_hour{provider="${call.provider}"} ${call.total}`);
            lines.push(`file_manager_provider_calls_failed_last_hour{provider="${call.provider}"} ${call.failed}`);
            lines.push(`file_manager_provider_call_average_ms{provider="${call.provider}"} ${call.average_ms}`);
        }

        const grants = metrics.grants as Record<string, number>;

        lines.push(`file_manager_grants_created_last_hour ${grants.created ?? 0}`);
        lines.push(`file_manager_grants_redeemed_last_hour ${grants.redeemed ?? 0}`);
        lines.push(`file_manager_grants_refused_last_hour ${grants.refused ?? 0}`);

        const dropped = metrics.dropped as Record<string, number>;

        lines.push(`file_manager_audit_lines_dropped_total ${dropped.audit_lines ?? 0}`);
        lines.push(`file_manager_provider_call_rows_dropped_total ${dropped.provider_call_rows ?? 0}`);

        return `${lines.join("\n")}\n`;
    }

    /**
     * Whether the database answers.
     *
     * @returns Whether it does.
     */
    public async databaseReady(): Promise<boolean> {
        try {
            await this.prisma.$queryRaw`SELECT 1`;

            return true;
        } catch {
            return false;
        }
    }
}
