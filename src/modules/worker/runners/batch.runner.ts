import { Injectable } from "@nestjs/common";
import type { ProcessQueue } from "@prisma/client";
import { FilesService } from "../../files/files.service";
import { TasksService } from "../../tasks/tasks.service";
import { SCOPES, type Identity } from "../../../types/auth/identity.types";
import type { BatchDeleteDetails, BatchUpdateDetails } from "../../../types/queue/process-details.types";
import type { ProcessOutcome, ProcessRunner } from "../../../types/queue/process-queue.types";

const CHUNK = 100;

/**
 * A batch asked for as a task: changes or deletions of more files than fit in a
 * call. It runs with the libraries of whoever asked for it, in chunks, and moves
 * the counters of the task as it goes.
 */
@Injectable()
export class BatchRunner implements ProcessRunner {
    public constructor(
        private readonly files: FilesService,
        private readonly tasks: TasksService,
    ) {}

    /**
     * Runs the job.
     *
     * @param process - The job.
     * @returns How it went.
     */
    public async run(process: ProcessQueue): Promise<ProcessOutcome> {
        const details = process.details as unknown as BatchUpdateDetails | BatchDeleteDetails;
        const identity: Identity = {
            subject: details.subject,
            method: "key",
            scopes: new Set(SCOPES),
            libraries: details.libraries === "*" ? "*" : new Set(details.libraries),
        };
        const summary: Record<string, number> = {};

        await this.tasks.start(details.taskUuid);

        if ("items" in details) {
            for (let start = 0; start < details.items.length; start += CHUNK) {
                const results = await this.files.updateMany(identity, details.items.slice(start, start + CHUNK));

                await this.count(details.taskUuid, results, summary);
            }
        } else {
            for (let start = 0; start < details.uuids.length; start += CHUNK) {
                const results = await this.files.deleteMany(identity, details.uuids.slice(start, start + CHUNK));

                await this.count(details.taskUuid, results, summary);
            }
        }

        await this.tasks.finish(details.taskUuid, "completed", summary);

        return { id: process.id, result: "succeeded" };
    }

    /**
     * Moves the counters of the task and the summary.
     *
     * @param taskUuid - The task.
     * @param results - The results of a chunk.
     * @param summary - The summary so far, by result.
     */
    private async count(taskUuid: string, results: readonly { status: string }[], summary: Record<string, number>): Promise<void> {
        const done = results.filter((one) => one.status === "updated" || one.status === "deleted").length;

        for (const result of results) summary[result.status] = (summary[result.status] ?? 0) + 1;

        await this.tasks.progress(taskUuid, done, results.length - done);
    }
}
