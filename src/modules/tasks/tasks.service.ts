import { Injectable } from "@nestjs/common";
import { ProcessType, type Task, type TaskKind } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { activeClient } from "../../database/transaction-context";
import { ProblemError } from "../../shared/http/problem.error";
import { ProcessQueueService } from "../queue/process-queue.service";
import type { Identity } from "../../types/auth/identity.types";
import type { ProcessDetailsByType } from "../../types/queue/process-details.types";

/**
 * Work too long to finish inside a call: a library synchronisation or a large
 * batch. The task is what the client follows with `GET /v1/tasks/{uuid}`; the
 * jobs of the queue do the work and move its counters.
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
     * @returns The task.
     */
    public async create(kind: TaskKind, subject: string, libraryId: bigint | null, total: number | null): Promise<Task> {
        return await activeClient().task.create({ data: { uuid: randomUUID(), kind, createdBy: subject, libraryId, total } });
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
     * Marks a task as running.
     *
     * @param uuid - The task.
     */
    public async start(uuid: string): Promise<void> {
        await activeClient().task.updateMany({ where: { uuid, status: "queued" }, data: { status: "running" } });
    }

    /**
     * Adds to the counters of a task.
     *
     * @param uuid - The task.
     * @param done - Items done.
     * @param failed - Items that failed.
     * @param total - The total, when it became known.
     */
    public async progress(uuid: string, done: number, failed: number, total?: number): Promise<void> {
        await activeClient().task.update({
            where: { uuid },
            data: { done: { increment: done }, failed: { increment: failed }, ...(total !== undefined ? { total } : {}) },
        });
    }

    /**
     * Closes a task with its summary.
     *
     * @param uuid - The task.
     * @param status - How it ended.
     * @param result - The summary.
     */
    public async finish(uuid: string, status: "completed" | "failed", result: Record<string, unknown>): Promise<void> {
        await activeClient().task.update({ where: { uuid }, data: { status, result: result as object, finishedAt: new Date() } });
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
            progress: { total: task.total, done: task.done, failed: task.failed },
            result: task.result ?? null,
            created_at: task.createdAt.toISOString(),
            finished_at: task.finishedAt?.toISOString() ?? null,
        };
    }
}
