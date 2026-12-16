import { Injectable } from "@nestjs/common";
import type { ProcessQueue } from "@prisma/client";
import { FilesService } from "../../files/files.service";
import { TasksService } from "../../tasks/tasks.service";
import { RequesterCheck } from "../requester-check";
import type { BatchDeleteDetails, BatchUpdateDetails } from "../../../types/queue/process-details.types";
import type { ProcessOutcome, ProcessRunner } from "../../../types/queue/process-queue.types";
import type { RequesterAccess, TaskPart } from "../../../types/tasks/tasks.types";

const CHUNK = 100;

/**
 * A batch asked for as a task: changes or deletions of more files than fit in a
 * call. It runs with the access of whoever asked for it, checked again now (see
 * {@link RequesterCheck}), and only with the scope it needs: `files:write` to
 * change, `files:delete` to delete. A requester whose key no longer works, or
 * who lacks that scope, fails the task.
 *
 * It goes in chunks, each in one transaction and each a part of the task: a
 * chunk already done when the job runs again is not done twice, and its
 * counters count once. The task completes `clean` when every item was done and
 * `partial` otherwise.
 */
@Injectable()
export class BatchRunner implements ProcessRunner {
    public constructor(
        private readonly files: FilesService,
        private readonly tasks: TasksService,
        private readonly requesters: RequesterCheck,
    ) {}

    /**
     * Runs the job.
     *
     * @param process - The job.
     * @returns How it went.
     */
    public async run(process: ProcessQueue): Promise<ProcessOutcome> {
        const details = process.details as unknown as BatchUpdateDetails | BatchDeleteDetails;
        const task = await this.tasks.find(details.taskUuid);

        if (!task) return { id: process.id, result: "skipped", reason: "the task was swept" };

        const updating = "items" in details;
        const needed = updating ? "files:write" : "files:delete";
        const access = (task.requesterAccess as unknown as RequesterAccess | null) ?? { method: "key", subject: details.subject, scopes: [needed], libraries: details.libraries };
        const identity = await this.requesters.identityOf(access);

        if (!identity) {
            await this.tasks.finish(details.taskUuid, { status: "failed", reason: "requester_revoked" });

            return { id: process.id, result: "skipped", reason: "the key of the requester no longer works" };
        }

        if (!identity.scopes.has(needed)) {
            await this.tasks.finish(details.taskUuid, { status: "failed", reason: "scope_missing" });

            return { id: process.id, result: "skipped", reason: `the requester does not hold ${needed}` };
        }

        await this.tasks.start(details.taskUuid);

        const size = updating ? details.items.length : details.uuids.length;

        for (let start = 0; start < size; start += CHUNK) {
            const part = `chunk:${start}`;

            if (await this.tasks.hasPart(details.taskUuid, part)) continue;

            const results = updating
                ? await this.files.updateMany(identity, details.items.slice(start, start + CHUNK))
                : await this.files.deleteMany(identity, details.uuids.slice(start, start + CHUNK));

            await this.tasks.recordPart(details.taskUuid, part, BatchRunner.partOf(results));
        }

        const sums = TasksService.sum(((await this.tasks.find(details.taskUuid))?.parts ?? {}) as unknown as Record<string, TaskPart>);

        await this.tasks.finish(details.taskUuid, { status: "completed", outcome: sums.failed === 0 ? "clean" : "partial", result: sums.counts });

        return { id: process.id, result: "succeeded" };
    }

    /**
     * The counters of one chunk.
     *
     * @param results - The result of each item of the chunk.
     * @returns The counters.
     */
    private static partOf(results: readonly { status: string }[]): TaskPart {
        const counts: Record<string, number> = {};

        for (const result of results) counts[result.status] = (counts[result.status] ?? 0) + 1;

        const done = (counts.updated ?? 0) + (counts.deleted ?? 0);

        return { done, failed: results.length - done, counts };
    }
}
