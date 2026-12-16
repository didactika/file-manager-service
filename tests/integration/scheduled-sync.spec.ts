import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaService } from "../../src/database/prisma.service";
import { LibrarySyncScheduler } from "../../src/modules/worker/library-sync.scheduler";
import { FAKE_BUNNY, FakeBunny } from "../support/fake-bunny";
import { drainQueue } from "../support/queue-drain";
import { createTestApplication, outboxEvents, resetDatabase, writeKeys, writeSecret } from "../support/test-application";
import type { TestKey } from "../support/types/test-application.types";
import type { FakeVideo } from "../support/types/fake-bunny.types";

describe("the scheduled library synchronisation", () => {
    let app: NestFastifyApplication;
    let admin: TestKey;
    const fake = new FakeBunny();

    beforeAll(async () => {
        process.env.LIBRARY_SYNC_INTERVAL_MINUTES = "15";
        process.env.LIBRARY_SYNC_MAX_DELETE_PERCENT = "50";
        await fake.start();
        admin = (await writeKeys([{ id: "admin" }])).admin!;
        app = await createTestApplication();
    });

    afterAll(async () => {
        await app.close();
        await fake.stop();
        delete process.env.LIBRARY_SYNC_INTERVAL_MINUTES;
        delete process.env.LIBRARY_SYNC_MAX_DELETE_PERCENT;
    });

    beforeEach(async () => {
        await resetDatabase(app);
        fake.videos.clear();
    });

    const request = async (method: "GET" | "POST" | "PUT", url: string, body?: unknown) => {
        const response = await app.inject({ method, url, headers: { ...admin.header, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, payload: body === undefined ? undefined : JSON.stringify(body) });

        return { status: response.statusCode, body: response.body ? JSON.parse(response.body) as Record<string, unknown> : null };
    };

    const video = (number: number, title: string, captions: Record<string, string> = {}): FakeVideo => {
        const guid = `0f0e0d0c-0b0a-4908-8706-${String(number).padStart(12, "0")}`;
        const created: FakeVideo = { guid, title, status: 4, length: 60, storageSize: 1000, availableResolutions: "360p", hasMP4Fallback: false, captions: new Map(Object.entries(captions).map(([key, label]) => [key, { label, content: Buffer.from("WEBVTT\n") }])), content: Buffer.from("video") };

        fake.videos.set(guid, created);

        return created;
    };

    const register = async (): Promise<void> => {
        writeSecret("bunny-stream-key", FAKE_BUNNY.streamApiKey);

        const settings = { api_url: `${fake.base}/stream-api`, tus_url: `${fake.base}/tusupload`, cdn_hostname: fake.base.replace("http://", ""), cdn_scheme: "http" };

        expect((await request("POST", "/v1/libraries/bunny-stream", { name: "Videos", bunny_stream: { library_id: FAKE_BUNNY.libraryId, ...settings } })).status).toBe(201);
        expect((await request("PUT", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/credentials`, { credentials: { api_key: "secret:bunny-stream-key" } })).status).toBe(200);
    };

    const age = async (minutes: number): Promise<void> => {
        await app.get(PrismaService).$executeRawUnsafe(`UPDATE "file_manager"."library" SET "last_sync_at" = "last_sync_at" - make_interval(mins => ${minutes})`);
    };

    const scheduled = async (minutesLater = 0): Promise<number> => {
        await age(minutesLater);

        const started = await app.get(LibrarySyncScheduler).startDue();

        await drainQueue(app);

        return started;
    };

    it("starts a synchronisation when it is due, never two at once nor before the interval", async () => {
        await register();
        video(1, "Lesson 01");

        expect(await app.get(LibrarySyncScheduler).startDue()).toBe(1);
        expect(await app.get(LibrarySyncScheduler).startDue()).toBe(0);
        await drainQueue(app);
        await age(5);
        expect(await app.get(LibrarySyncScheduler).startDue()).toBe(0);
        await age(11);
        expect(await app.get(LibrarySyncScheduler).startDue()).toBe(1);
        await drainQueue(app);

        const tasks = await app.get(PrismaService).task.findMany({ where: { kind: "library_sync" } });

        expect(tasks.map((task) => [task.createdBy, task.status, task.outcome])).toEqual([["scheduler", "completed", "clean"], ["scheduler", "completed", "clean"]]);
    });

    it("looks for due libraries once a minute whichever replica asks", async () => {
        await register();
        video(1, "Lesson 01");

        expect(await app.get(LibrarySyncScheduler).startDueOncePerMinute()).toBe(1);
        await drainQueue(app);
        await age(16);
        expect(await app.get(LibrarySyncScheduler).startDueOncePerMinute()).toBe(0);
        await app.get(PrismaService).$executeRawUnsafe(`UPDATE "operations"."scheduled_run" SET "last_run_at" = "last_run_at" - interval '61 seconds'`);
        expect(await app.get(LibrarySyncScheduler).startDueOncePerMinute()).toBe(1);
    });

    it("brings in what was changed at the provider by hand: titles, captions added, relabelled and deleted, and deleted videos", async () => {
        await register();

        const first = video(1, "Lesson 01", { "es": "Español", "en-auto": "English (auto)" });
        const second = video(2, "Lesson 02");

        video(3, "Lesson 03");
        expect(await scheduled()).toBe(1);

        const before = (await outboxEvents(app)).length;

        first.title = "Lesson 01, revised";
        first.captions.delete("en-auto");
        first.captions.set("fr", { label: "Français", content: Buffer.from("WEBVTT\n") });
        first.captions.get("es")!.label = "Español (revisado)";
        fake.videos.delete(second.guid);

        expect(await scheduled(16)).toBe(1);

        const events = (await outboxEvents(app)).slice(before);
        const names = events.map((event) => event.name).sort();

        expect(names).toEqual(["attachment_removed", "attachment_stored", "file_deleted", "file_updated", "library_synchronised"]);
        expect(events.find((event) => event.name === "file_updated")!.payload).toMatchObject({ changes: { name: "Lesson 01, revised" } });
        expect(events.find((event) => event.name === "attachment_removed")!.payload).toMatchObject({ attachment: { kind: "caption", key: "en-auto", origin: "generated" } });
        expect(events.find((event) => event.name === "attachment_stored")!.payload).toMatchObject({ attachment: { kind: "caption", key: "fr", origin: "manual" } });

        const attachments = await app.get(PrismaService).attachment.findMany({ orderBy: { key: "asc" } });

        expect(attachments.map((one) => [one.key, one.label])).toEqual([["es", "Español (revisado)"], ["fr", "Français"]]);

        const quiet = (await outboxEvents(app)).length;

        expect(await scheduled(16)).toBe(1);
        expect((await outboxEvents(app)).slice(quiet).map((event) => event.name)).toEqual(["library_synchronised"]);
    });

    it("removes nothing and raises a notice when any synchronisation would remove too much of the library", async () => {
        await register();
        video(1, "Lesson 01");
        video(2, "Lesson 02");
        video(3, "Lesson 03");
        expect(await scheduled()).toBe(1);

        const before = (await outboxEvents(app)).length;

        fake.videos.clear();
        video(3, "Lesson 03");
        expect(await scheduled(16)).toBe(1);

        const events = (await outboxEvents(app)).slice(before);

        expect(events.map((event) => event.name)).toEqual(["library_synchronised", "notification_generated"]);
        expect(events[1]!.payload).toMatchObject({ notification: { kind: "library_sync_deletions_withheld", severity: "warning", details: { files_not_listed: 2, reason: "over_percent", max_delete_percent: 50 } } });
        expect(await app.get(PrismaService).file.count()).toBe(3);

        const task = await app.get(PrismaService).task.findFirstOrThrow({ where: { kind: "library_sync" }, orderBy: { createdAt: "desc" } });

        expect(task).toMatchObject({ status: "completed", outcome: "withheld", result: { deleted: 0, deletions_withheld: 2, withheld_reason: "over_percent" } });

        const manual = await request("POST", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/sync`);

        expect(manual.status).toBe(202);
        await drainQueue(app);
        expect(await app.get(PrismaService).file.count()).toBe(3);
        expect((await request("GET", `/v1/tasks/${String(manual.body!.uuid)}`)).body).toMatchObject({ status: "completed", outcome: "withheld", result: { withheld_reason: "over_percent" } });
    });
});
