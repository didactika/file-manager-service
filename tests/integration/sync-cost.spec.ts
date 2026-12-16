import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService } from "../../src/database/prisma.service";
import { FAKE_BUNNY, FakeBunny } from "../support/fake-bunny";
import { drainQueue } from "../support/queue-drain";
import { createTestApplication, outboxEvents, resetDatabase, writeKeys, writeSecret } from "../support/test-application";
import type { TestKey } from "../support/types/test-application.types";

/** How many videos the library holds; `SYNC_COST_VIDEOS` raises it to measure a library of production size. */
const VIDEOS = Number(process.env.SYNC_COST_VIDEOS ?? 30);

describe("the cost of synchronising a video library that did not change", () => {
    let app: NestFastifyApplication;
    let admin: TestKey;
    const fake = new FakeBunny();

    beforeAll(async () => {
        await fake.start();
        admin = (await writeKeys([{ id: "admin" }])).admin!;
        app = await createTestApplication();
        await resetDatabase(app);
    });

    afterAll(async () => {
        await app.close();
        await fake.stop();
    });

    const request = async (method: "GET" | "POST" | "PUT", url: string, body?: unknown) => {
        const response = await app.inject({ method, url, headers: { ...admin.header, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, payload: body === undefined ? undefined : JSON.stringify(body) });

        return { status: response.statusCode, body: response.body ? JSON.parse(response.body) as Record<string, unknown> : null };
    };

    const sync = async (): Promise<{ task: Record<string, unknown>; seconds: number }> => {
        const started = Date.now();
        const task = await request("POST", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/sync`);

        await drainQueue(app);

        return { task: (await request("GET", `/v1/tasks/${String(task.body!.uuid)}`)).body!, seconds: (Date.now() - started) / 1000 };
    };

    it("writes nothing and announces nothing but the synchronisation itself when nothing changed", async () => {
        writeSecret("bunny-stream-key", FAKE_BUNNY.streamApiKey);

        const settings = { api_url: `${fake.base}/stream-api`, tus_url: `${fake.base}/tusupload`, cdn_hostname: fake.base.replace("http://", ""), cdn_scheme: "http" };

        await request("POST", "/v1/libraries/bunny-stream", { name: "Videos", bunny_stream: { library_id: FAKE_BUNNY.libraryId, ...settings } });
        await request("PUT", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/credentials`, { credentials: { api_key: "secret:bunny-stream-key" } });

        for (let number = 1; number <= VIDEOS; number++) {
            const guid = `0f0e0d0c-0b0a-4908-8706-${String(number).padStart(12, "0")}`;
            const captions = new Map([["es", { label: "Español", content: Buffer.from("WEBVTT\n") }], ["en-auto", { label: "English (auto)", content: Buffer.from("WEBVTT\n") }]]);

            fake.videos.set(guid, { guid, title: `Lesson ${number}`, status: 4, length: 600, storageSize: 50_000_000, availableResolutions: "240p,360p,720p", hasMP4Fallback: true, captions, content: Buffer.from("video") });
        }

        const first = await sync();

        expect(first.task).toMatchObject({ status: "completed", outcome: "clean", result: { created: VIDEOS } });

        const prisma = app.get(PrismaService);
        const before = await prisma.file.findMany({ select: { uuid: true, renditionsAt: true, providerData: true } });

        await prisma.resilientMqOutboxEvent.deleteMany({});

        const second = await sync();
        const after = await prisma.file.findMany({ select: { uuid: true, renditionsAt: true, providerData: true } });

        if (process.env.SYNC_COST_VIDEOS) process.stdout.write(`${JSON.stringify({ videos: VIDEOS, first_seconds: first.seconds, second_seconds: second.seconds, second_result: second.task.result })}\n`);

        expect(second.task).toMatchObject({ status: "completed", outcome: "clean", result: { created: 0, updated: 0, deleted: 0 } });
        expect((await outboxEvents(app)).map((event) => event.name)).toEqual(["library_synchronised"]);
        expect(after).toHaveLength(before.length);
        expect(after.filter((file) => before.some((one) => one.uuid === file.uuid && one.renditionsAt?.getTime() === file.renditionsAt?.getTime()))).toHaveLength(0);
    });
});
