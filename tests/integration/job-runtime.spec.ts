import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { ConfigService } from "@nestjs/config";
import { ProcessStatus, ProcessType, type ProcessQueue } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaService } from "../../src/database/prisma.service";
import { ProviderCallDeadline } from "../../src/modules/providers/core/provider-call-deadline";
import { FileManagerWorker } from "../../src/modules/worker/file-manager.worker";
import { ProviderNotificationRunner } from "../../src/modules/worker/runners/provider-notification.runner";
import { createTestApplication } from "../support/test-application";
import type { ProcessOutcome } from "../../src/types/queue/process-queue.types";

describe("the runtime of a job", () => {
    let app: NestFastifyApplication;

    beforeAll(async () => {
        app = await createTestApplication();
    });

    afterAll(async () => {
        await app.close();
    });

    const worker = (): { maxRuntimeMsFor(type: ProcessType): number | null; runOne(process: ProcessQueue, signal: AbortSignal): Promise<ProcessOutcome> } => app.get(FileManagerWorker) as never;

    it("gives every kind of job JOB_MAX_RUNTIME_MS", () => {
        const limit = app.get(ConfigService).getOrThrow<number>("JOB_MAX_RUNTIME_MS");

        for (const type of Object.values(ProcessType)) expect(worker().maxRuntimeMsFor(type)).toBe(limit);
    });

    it("still reads a job that an older version left in MISSING_INFORMATION", async () => {
        const jobs = app.get(PrismaService).processQueue;
        const { id } = await jobs.create({ data: { type: ProcessType.PROVIDER_NOTIFICATION, status: ProcessStatus.MISSING_INFORMATION, details: {} } });

        try {
            expect((await jobs.findUniqueOrThrow({ where: { id } })).status).toBe("MISSING_INFORMATION");
        } finally {
            await jobs.delete({ where: { id } });
        }
    });

    it("runs the provider calls of a job under the signal the queue aborts when the job runs too long", async () => {
        const controller = new AbortController();
        let seen: AbortSignal | undefined;
        const run = vi.spyOn(ProviderNotificationRunner.prototype, "run").mockImplementation(async (process) => {
            seen = ProviderCallDeadline.signal();

            return { id: process.id, result: "succeeded" };
        });

        try {
            const process = { id: 100001, type: ProcessType.PROVIDER_NOTIFICATION, status: ProcessStatus.PROCESSING, details: { libraryId: "1", providerRef: "example" } } as unknown as ProcessQueue;

            await worker().runOne(process, controller.signal);
            controller.abort();

            expect(seen).toBe(controller.signal);
            expect(seen?.aborted).toBe(true);
        } finally {
            run.mockRestore();
        }
    });
});
