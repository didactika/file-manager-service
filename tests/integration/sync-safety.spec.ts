import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { ProcessType } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaService } from "../../src/database/prisma.service";
import { LibrariesService } from "../../src/modules/libraries/libraries.service";
import { LibrarySyncPageRunner } from "../../src/modules/worker/runners/library-sync-page.runner";
import { FAKE_BUNNY, FakeBunny } from "../support/fake-bunny";
import { drainQueue } from "../support/queue-drain";
import { createTestApplication, outboxEvents, resetDatabase, writeKeys, writeSecret } from "../support/test-application";
import type { TestKey } from "../support/types/test-application.types";
import type { FakeVideo } from "../support/types/fake-bunny.types";

describe("the safety of a synchronisation", () => {
    let app: NestFastifyApplication;
    let admin: TestKey;
    const fake = new FakeBunny();

    beforeAll(async () => {
        process.env.LIBRARY_SYNC_MAX_DELETE_PERCENT = "50";
        process.env.LIBRARY_SYNC_MAX_CONFIRMATIONS = "2";
        await fake.start();
        admin = (await writeKeys([{ id: "admin" }])).admin!;
        app = await createTestApplication();
    });

    afterAll(async () => {
        await app.close();
        await fake.stop();
        delete process.env.LIBRARY_SYNC_MAX_DELETE_PERCENT;
        delete process.env.LIBRARY_SYNC_MAX_CONFIRMATIONS;
    });

    beforeEach(async () => {
        await resetDatabase(app);
        fake.reset();
    });

    const request = async (method: "GET" | "POST" | "PUT", url: string, body?: unknown) => {
        const response = await app.inject({ method, url, headers: { ...admin.header, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, payload: body === undefined ? undefined : JSON.stringify(body) });

        return { status: response.statusCode, body: response.body ? JSON.parse(response.body) as Record<string, unknown> : null };
    };

    const video = (number: number, status = 4): FakeVideo => {
        const guid = `0f0e0d0c-0b0a-4908-8706-${String(number).padStart(12, "0")}`;
        const created: FakeVideo = { guid, title: `Lesson ${number}`, status, length: 60, storageSize: 1000, availableResolutions: "360p", hasMP4Fallback: false, captions: new Map(), content: Buffer.from("video") };

        fake.videos.set(guid, created);

        return created;
    };

    const register = async (): Promise<void> => {
        writeSecret("bunny-stream-key", FAKE_BUNNY.streamApiKey);

        const settings = { api_url: `${fake.base}/stream-api`, tus_url: `${fake.base}/tusupload`, cdn_hostname: fake.base.replace("http://", ""), cdn_scheme: "http" };

        await request("POST", "/v1/libraries/bunny-stream", { name: "Videos", bunny_stream: { library_id: FAKE_BUNNY.libraryId, ...settings } });
        await request("PUT", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/credentials`, { credentials: { api_key: "secret:bunny-stream-key" } });
    };

    const sync = async (): Promise<Record<string, unknown>> => {
        const task = await request("POST", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/sync`);

        await drainQueue(app);

        return (await request("GET", `/v1/tasks/${String(task.body!.uuid)}`)).body!;
    };

    it("asks the provider before removing a file the listing left out, and keeps the ones it still has", async () => {
        await register();

        for (let number = 1; number <= 6; number++) video(number);

        expect(await sync()).toMatchObject({ status: "completed", outcome: "clean", result: { created: 6 } });

        const hidden = video(1);

        fake.hiddenFromListing.add(hidden.guid);
        fake.videos.delete(video(2).guid);

        expect(await sync()).toMatchObject({ status: "completed", outcome: "clean", result: { created: 0, deleted: 1 } });
        expect(await app.get(PrismaService).file.count()).toBe(5);
        expect(await app.get(PrismaService).file.findFirst({ where: { providerRef: hidden.guid } })).not.toBeNull();
        expect(fake.requests).toContain(`GET /stream-api/library/${FAKE_BUNNY.libraryId}/videos/${hidden.guid}`);
    });

    it("removes nothing when a library with files is listed empty, and says so", async () => {
        await register();
        video(1);
        video(2);
        await sync();

        for (const guid of fake.videos.keys()) fake.hiddenFromListing.add(guid);

        const before = (await outboxEvents(app)).length;

        expect(await sync()).toMatchObject({ outcome: "withheld", result: { deleted: 0, deletions_withheld: 2, withheld_reason: "empty_listing" } });
        expect(await app.get(PrismaService).file.count()).toBe(2);
        expect((await outboxEvents(app)).slice(before).map((event) => event.name)).toEqual(["library_synchronised", "notification_generated"]);
    });

    it("confirms at most LIBRARY_SYNC_MAX_CONFIRMATIONS files and holds the rest back as a partial outcome", async () => {
        await register();

        for (let number = 1; number <= 10; number++) video(number);

        await sync();

        for (const number of [1, 2, 3]) fake.videos.delete(video(number).guid);

        expect(await sync()).toMatchObject({ outcome: "partial", result: { deleted: 2, deletions_withheld: 1, withheld_reason: "confirmations_exhausted" } });
        expect(await app.get(PrismaService).file.count()).toBe(8);
    });

    it("tells the files a synchronisation listed by its generation, not by the clocks of the replicas", async () => {
        await register();
        video(1);
        video(2);

        const first = await sync();
        const files = await app.get(PrismaService).file.findMany();

        expect(files.map((file) => file.syncGeneration)).toEqual([first.uuid, first.uuid]);

        await app.get(PrismaService).file.updateMany({ data: { syncedAt: new Date(Date.now() + 3_600_000), createdAt: new Date(Date.now() - 3_600_000) } });

        const second = await sync();

        expect(second).toMatchObject({ outcome: "clean", result: { deleted: 0 } });
        expect((await app.get(PrismaService).file.findMany()).map((file) => file.syncGeneration)).toEqual([second.uuid, second.uuid]);
    });

    it("counts a page that runs twice once", async () => {
        await register();
        video(1);
        video(2);

        const task = await request("POST", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/sync`);

        await drainQueue(app, [ProcessType.LIBRARY_SYNC]);

        const page = await app.get(PrismaService).processQueue.findFirstOrThrow({ where: { type: ProcessType.LIBRARY_SYNC_PAGE } });

        await app.get(LibrarySyncPageRunner).run(page);
        await app.get(LibrarySyncPageRunner).run(page);

        expect((await request("GET", `/v1/tasks/${String(task.body!.uuid)}`)).body).toMatchObject({ progress: { done: 2 }, result: { created: 2, updated: 0, deleted: 0 } });
    });

    it("starts one synchronisation when two are asked for at once", async () => {
        await register();

        const library = await app.get(PrismaService).library.findFirstOrThrow();
        const started = await Promise.all([1, 2, 3, 4].map(async () => await app.get(LibrariesService).startSynchronisation(library.id, "someone")));

        expect(started.filter((one) => one?.created)).toHaveLength(1);
        expect(new Set(started.map((one) => one?.task.uuid)).size).toBe(1);
        expect(await app.get(PrismaService).task.count({ where: { kind: "library_sync" } })).toBe(1);
    });

    it("adopts again a file whose deletion mark has expired, and keeps out one whose mark still counts", async () => {
        await register();

        const kept = video(1);
        const back = video(2);

        for (let number = 3; number <= 6; number++) video(number);

        await sync();

        const prisma = app.get(PrismaService);
        const files = await prisma.file.findMany({ where: { providerRef: { in: [kept.guid, back.guid] } } });

        for (const file of files) expect((await request("POST", "/v1/files/batch/delete", { uuids: [file.uuid] })).status).toBe(200);

        video(1);
        video(2);

        const marks = await prisma.deletedRecord.findMany({ where: { modelName: "file" } });

        expect(marks.every((mark) => mark.expiresAt.getTime() - mark.deletedAt.getTime() === 30 * 86_400_000)).toBe(true);

        await prisma.deletedRecord.updateMany({ where: { modelName: "file", key: { endsWith: back.guid } }, data: { expiresAt: new Date(Date.now() - 60_000) } });
        await sync();

        expect(await prisma.file.findFirst({ where: { providerRef: back.guid } })).not.toBeNull();
        expect(await prisma.file.findFirst({ where: { providerRef: kept.guid } })).toBeNull();
    });
});
