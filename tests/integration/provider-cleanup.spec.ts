import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { ProcessStatus, ProcessType } from "@prisma/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaService } from "../../src/database/prisma.service";
import { FilesService } from "../../src/modules/files/files.service";
import { BunnyStreamProvider } from "../../src/modules/providers/bunny/bunny-stream.provider";
import { ProviderError } from "../../src/modules/providers/core/provider.error";
import { ProviderObjectRemovalRunner } from "../../src/modules/worker/runners/provider-object-removal.runner";
import { FAKE_BUNNY, FakeBunny } from "../support/fake-bunny";
import { drainQueue } from "../support/queue-drain";
import { createTestApplication, outboxEvents, resetDatabase, writeKeys, writeSecret } from "../support/test-application";
import type { TestKey } from "../support/types/test-application.types";

describe("what no file owns at a provider", () => {
    let app: NestFastifyApplication;
    let admin: TestKey;
    const fake = new FakeBunny();

    beforeAll(async () => {
        await fake.start();
        admin = (await writeKeys([{ id: "admin" }])).admin!;
        app = await createTestApplication();
    });

    afterAll(async () => {
        await app.close();
        await fake.stop();
    });

    beforeEach(async () => {
        await resetDatabase(app);
        fake.reset();
        writeSecret("bunny-stream-key", FAKE_BUNNY.streamApiKey);

        const settings = { api_url: `${fake.base}/stream-api`, tus_url: `${fake.base}/tusupload`, cdn_hostname: fake.base.replace("http://", ""), cdn_scheme: "http" };

        await request("POST", "/v1/libraries/bunny-stream", { name: "Videos", bunny_stream: { library_id: FAKE_BUNNY.libraryId, ...settings } });
        await request("PUT", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/credentials`, { credentials: { api_key: "secret:bunny-stream-key" } });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    const request = async (method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: unknown) => {
        const response = await app.inject({ method, url, headers: { ...admin.header, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, payload: body === undefined ? undefined : JSON.stringify(body) });

        return { status: response.statusCode, body: response.body ? JSON.parse(response.body) as Record<string, unknown> : null };
    };

    const create = async (): Promise<{ uuid: string; guid: string }> => {
        const created = await request("POST", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/files`, { name: "Lesson.mp4", media_type: "video/mp4" });
        const file = created.body!.file as { uuid: string; bunny_stream: { video_id: string } };

        return { uuid: file.uuid, guid: file.bunny_stream.video_id };
    };

    const jobs = async (type: ProcessType) => await app.get(PrismaService).processQueue.findMany({ where: { type }, orderBy: { id: "asc" } });

    it("removes what the provider reserved for a file whose creation stopped before its row was finished, once its creation can no longer finish", async () => {
        const internals = FilesService.prototype as unknown as Record<string, () => Promise<unknown>>;

        vi.spyOn(internals, "finishRow").mockRejectedValueOnce(new Error("the process stopped"));
        vi.spyOn(internals, "undoReservation").mockResolvedValueOnce(undefined);

        expect((await request("POST", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/files`, { name: "Lesson.mp4", media_type: "video/mp4" })).status).toBe(500);

        const prisma = app.get(PrismaService);
        const [guid] = [...fake.videos.keys()];
        const [cleanup] = await jobs(ProcessType.PROVIDER_ORPHAN_CLEANUP);

        expect(guid).toBeDefined();
        expect(await prisma.file.count()).toBe(1);
        expect(cleanup).toMatchObject({ status: ProcessStatus.PENDING, details: { providerRef: guid } });
        expect(cleanup!.availableAt.getTime() - cleanup!.createdAt.getTime()).toBeGreaterThan(9.5 * 60_000);
        expect(cleanup!.availableAt.getTime() - cleanup!.createdAt.getTime()).toBeLessThan(10.5 * 60_000);

        expect(await drainQueue(app, [ProcessType.PROVIDER_ORPHAN_CLEANUP])).toEqual([expect.objectContaining({ result: "succeeded", reason: "removed at the provider" })]);
        expect(fake.videos.size).toBe(0);
        expect(await prisma.file.count()).toBe(0);
        expect((await outboxEvents(app)).map((event) => event.name)).not.toContain("file_created");
    });

    it("cancels the cleanup of a reservation once the file is finished, and never removes what a file owns", async () => {
        const { uuid, guid } = await create();
        const [cleanup] = await jobs(ProcessType.PROVIDER_ORPHAN_CLEANUP);

        expect(cleanup).toMatchObject({ status: ProcessStatus.CANCELED, dedupeKey: null, details: { fileUuid: uuid, providerRef: guid, skippedReason: "the file was finished" } });
        expect(await app.get(ProviderObjectRemovalRunner).for(ProcessType.PROVIDER_ORPHAN_CLEANUP).run(cleanup!)).toMatchObject({ result: "canceled", reason: "the file was finished" });
        expect(fake.videos.has(guid)).toBe(true);
    });

    it("deletes a file at once and leaves its removal at the provider to a job when the provider fails, which tries until it is gone", async () => {
        const { uuid, guid } = await create();

        vi.spyOn(BunnyStreamProvider.prototype, "remove").mockRejectedValueOnce(new ProviderError("bunny-stream", "delete_video", true));

        expect((await request("DELETE", `/v1/files/${uuid}`)).status).toBe(204);
        expect(await app.get(PrismaService).file.count()).toBe(0);
        expect((await outboxEvents(app)).filter((event) => event.name === "file_deleted")).toHaveLength(1);
        expect(fake.videos.has(guid)).toBe(true);

        const [deletion] = await jobs(ProcessType.PROVIDER_OBJECT_DELETION);

        expect(deletion).toMatchObject({ status: ProcessStatus.PENDING, details: { fileUuid: uuid, providerRef: guid } });
        expect(deletion!.availableAt.getTime() - deletion!.createdAt.getTime()).toBeGreaterThan(4.5 * 60_000);

        vi.spyOn(BunnyStreamProvider.prototype, "remove").mockRejectedValueOnce(new ProviderError("bunny-stream", "delete_video", true));

        await expect(app.get(ProviderObjectRemovalRunner).for(ProcessType.PROVIDER_OBJECT_DELETION).run(deletion!)).rejects.toBeInstanceOf(ProviderError);
        expect(fake.videos.has(guid)).toBe(true);

        expect(await drainQueue(app, [ProcessType.PROVIDER_OBJECT_DELETION])).toEqual([expect.objectContaining({ result: "succeeded" })]);
        expect(fake.videos.has(guid)).toBe(false);
    });

    it("cancels the removal job when the provider removes the file at once, also for a batch", async () => {
        const one = await create();
        const two = await create();
        const three = await create();

        expect((await request("DELETE", `/v1/files/${one.uuid}`)).status).toBe(204);

        vi.spyOn(BunnyStreamProvider.prototype, "remove").mockRejectedValueOnce(new ProviderError("bunny-stream", "delete_video", true));

        const batch = await request("POST", "/v1/files/batch/delete", { uuids: [two.uuid, three.uuid] });

        expect(batch.body!.results).toEqual(expect.arrayContaining([{ uuid: two.uuid, status: "deleted" }, { uuid: three.uuid, status: "deleted" }]));
        expect((await jobs(ProcessType.PROVIDER_OBJECT_DELETION)).map((job) => job.status)).toEqual([ProcessStatus.CANCELED, ProcessStatus.PENDING, ProcessStatus.PENDING]);
        expect(fake.videos.has(one.guid)).toBe(false);

        await drainQueue(app, [ProcessType.PROVIDER_OBJECT_DELETION]);

        expect(fake.videos.size).toBe(0);
    });
});
