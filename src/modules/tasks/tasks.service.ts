import { Injectable } from "@nestjs/common";
import { type ProcessType, type Task, type TaskKind } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { activeClient, runTransaction } from "../../database/transaction-context";
import { ProblemError } from "../../shared/http/problem.error";
import { ProcessQueueService } from "../queue/process-queue.service";
import type { Identity } from "../../types/auth/identity.types";
import type { ProcessDetailsByType } from "../../types/queue/process-details.types";
import type { RequesterAccess, TaskEnding, TaskPart } from "../../types/tasks/tasks.types";

/**
 * Work too long to finish inside a call: a library synchronisation or a large
 * batch. The task is what the client follows with `GET /v1/tasks/{uuid}`; the
 * jobs of the queue do the work and move its counters.
 *
 * The counters are kept per part (a page, a chunk) and summed from the parts,
 * so a part that runs twice, because its job was tried again, counts once.
 * Every time a task records is the database's.
 */
@Injectable()
export class TasksService {
    public constructor(private readonly queue: ProcessQueueService) {}

    /**
     * Creates a task.
     *
     * @param kind - What it does.
     * @param subject - Who asked for it.
     * @param libraryId - The library it is about, when there is one.
     * @param total - How many items it has, when known.
     * @param access - The scopes and libraries of whoever asked, to check again when it runs.
     * @returns The task.
     */
    public async create(kind: TaskKind, subject: string, libraryId: bigint | null, total: number | null, access?: RequesterAccess): Promise<Task> {
        return await activeClient().task.create({ data: { uuid: randomUUID(), kind, createdBy: subject, libraryId, total, ...(access ? { requesterAccess: access as object } : {}) } });
    }

    /**
     * The access of an identity, as a task keeps it.
     *
     * @param identity - Who asks.
     * @returns The access.
     */
    public static accessOf(identity: Identity): RequesterAccess {
        return {
            method: identity.method,
            subject: identity.subject,
            scopes: [...identity.scopes].sort(),
            libraries: identity.libraries === "*" ? "*" : [...identity.libraries].sort(),
        };
    }

    /**
     * Queues a job of a task.
     *
     * @param type - The type of job.
     * @param details - Its details.
     * @returns Resolves once it is queued.
     */
    public async enqueue<T extends ProcessType>(type: T, details: ProcessDetailsByType[T]): Promise<void> {
        await this.queue.enqueue(type, details);
    }

    /**
     * Reads a task the identity may see: one it asked for, or any one for an
     * identity that sees every library.
     *
     * @param identity - The caller.
     * @param uuid - The task.
     * @returns The task.
     */
    public async get(identity: Identity, uuid: string): Promise<Record<string, unknown>> {
        const task = await activeClient().task.findUnique({ where: { uuid } });

        if (!task || (task.createdBy !== identity.subject && identity.libraries !== "*")) throw ProblemError.notFound("Task");

        return TasksService.toApi(task);
    }

    /**
     * Reads a task for the worker.
     *
     * @param uuid - The task.
     * @returns The task, or null when it was swept.
     */
    public async find(uuid: string): Promise<Task | null> {
        return await activeClient().task.findUnique({ where: { uuid } });
    }

    /**
     * Marks a task as running, once, and keeps when it started by the
     * database clock.
     *
     * Raw SQL for correctness: the start is stamped by the database clock in
     * the statement that moves the task.
     *
     * @param uuid - The task.
     * @returns When it started.
     */
    public async start(uuid: string): Promise<Date> {
        await activeClient().$executeRaw`
            UPDATE "file_manager"."task"
            SET "status" = 'running', "started_at" = COALESCE("started_at", now()), "updated_at" = now()
            WHERE "uuid" = ${uuid}::uuid AND "status" = 'queued'`;

        const task = await activeClient().task.findUniqueOrThrow({ where: { uuid }, select: { startedAt: true } });

        return task.startedAt ?? new Date();
    }

    /**
     * Whether a part of a task was already recorded.
     *
     * @param uuid - The task.
     * @param part - The part.
     * @returns Whether it was.
     */
    public async hasPart(uuid: string, part: string): Promise<boolean> {
        const task = await activeClient().task.findUnique({ where: { uuid }, select: { parts: true } });

        return Boolean(task && Object.hasOwn(task.parts as object, part));
    }

    /**
     * Records the counters of one part of a task and sums every part again
     * into its counters and its result. A part already recorded keeps what it
     * recorded first: a job run again after its part was recorded finds less
     * to do, and must not make the counters say so.
     *
     * @param uuid - The task.
     * @param part - The part: `page:<n>`, `chunk:<n>`.
     * @param counters - What the part did.
     * @param total - The total, when it became known.
     * @returns The parts recorded so far.
     */
    public async recordPart(uuid: string, part: string, counters: TaskPart, total?: number): Promise<Record<string, TaskPart>> {
        return await runTransaction(async (tx) => {
            await tx.$queryRaw`SELECT "id" FROM "file_manager"."task" WHERE "uuid" = ${uuid}::uuid FOR UPDATE`;

            const task = await tx.task.findUniqueOrThrow({ where: { uuid }, select: { parts: true } });
            const recorded = task.parts as unknown as Record<string, TaskPart>;

            if (Object.hasOwn(recorded, part)) return recorded;

            const parts = { ...recorded, [part]: counters };
            const sums = TasksService.sum(parts);

            await tx.task.update({ where: { uuid }, data: { parts: parts as object, done: sums.done, failed: sums.failed, result: sums.counts, ...(total !== undefined ? { total } : {}) } });

            return parts;
        });
    }

    /**
     * The sums of the parts of a task.
     *
     * @param parts - The parts.
     * @returns The sums.
     */
    public static sum(parts: Readonly<Record<string, TaskPart>>): TaskPart & { counts: Record<string, number> } {
        const counts: Record<string, number> = {};
        let done = 0;
        let failed = 0;

        for (const one of Object.values(parts)) {
            done += one.done;
            failed += one.failed;

            for (const [name, value] of Object.entries(one.counts)) counts[name] = (counts[name] ?? 0) + value;
        }

        return { done, failed, counts };
    }

    /**
     * Closes a task, once: a task already closed stays as it was.
     *
     * Raw SQL for correctness: it closes only a task still open, timed by the
     * database clock.
     *
     * @param uuid - The task.
     * @param ending - How it ended: completed with its outcome and result, or failed and why.
     * @returns Whether this call closed it.
     */
    public async finish(uuid: string, ending: TaskEnding): Promise<boolean> {
        const outcome = ending.status === "completed" ? ending.outcome : null;
        const reason = ending.status === "failed" ? ending.reason : null;
        const result = ending.result === undefined ? null : JSON.stringify(ending.result);
        const closed = await activeClient().$executeRaw`
            UPDATE "file_manager"."task"
            SET "status" = ${ending.status}::"file_manager"."TaskStatus",
                "outcome" = ${outcome}::"file_manager"."TaskOutcome",
                "failure_reason" = ${reason},
                "result" = COALESCE(${result}::jsonb, "result"),
                "finished_at" = now(),
                "updated_at" = now()
            WHERE "uuid" = ${uuid}::uuid AND "status" IN ('queued', 'running')`;

        return closed > 0;
    }

    /**
     * A task as the API answers it.
     *
     * @param task - The row.
     * @returns The task.
     */
    public static toApi(task: Task): Record<string, unknown> {
        return {
            uuid: task.uuid,
            kind: task.kind,
            status: task.status,
            ...(task.status === "completed" ? { outcome: task.outcome } : {}),
            ...(task.status === "failed" ? { failure_reason: task.failureReason } : {}),
            progress: { total: task.total, done: task.done, failed: task.failed },
            result: task.result ?? null,
            created_at: task.createdAt.toISOString(),
            started_at: task.startedAt?.toISOString() ?? null,
            finished_at: task.finishedAt?.toISOString() ?? null,
        };
    }
}
