import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { ProcessStatus, ProcessType } from "@prisma/client";
import { PassThrough } from "node:stream";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaService } from "../../src/database/prisma.service";
import { FileStateService } from "../../src/modules/files/file-state.service";
import { LibraryResolver } from "../../src/modules/libraries/library.resolver";
import { UploadsService } from "../../src/modules/uploads/uploads.service";
import { RetentionRunner } from "../../src/modules/worker/runners/retention.runner";
import { FAKE_BUNNY, FakeBunny } from "../support/fake-bunny";
import { drainQueue } from "../support/queue-drain";
import { createTestApplication, outboxEvents, resetDatabase, writeKeys, writeSecret } from "../support/test-application";
import type { TestKey } from "../support/types/test-application.types";

describe("the life of a file", () => {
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
    });

    const request = async (method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: unknown, key: TestKey | null = admin, headers: Record<string, string> = {}) => {
        const raw = Buffer.isBuffer(body);
        const response = await app.inject({ method, url, headers: { ...(key ? key.header : {}), ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}), ...headers }, payload: body === undefined ? undefined : raw ? (body as Buffer) : JSON.stringify(body) });

        return { status: response.statusCode, body: response.body ? JSON.parse(response.body) as Record<string, unknown> : null };
    };

    const bunny = async (): Promise<void> => {
        writeSecret("bunny-stream-key", FAKE_BUNNY.streamApiKey);

        const settings = { api_url: `${fake.base}/stream-api`, tus_url: `${fake.base}/tusupload`, cdn_hostname: fake.base.replace("http://", ""), cdn_scheme: "http" };

        await request("POST", "/v1/libraries/bunny-stream", { name: "Videos", bunny_stream: { library_id: FAKE_BUNNY.libraryId, ...settings } });
        await request("PUT", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/credentials`, { credentials: { api_key: "secret:bunny-stream-key" } });
    };

    const bunnyFile = async (): Promise<{ uuid: string; guid: string }> => {
        const created = await request("POST", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/files`, { name: "Lesson.mp4", media_type: "video/mp4" });
        const file = created.body!.file as { uuid: string; bunny_stream: { video_id: string } };

        return { uuid: file.uuid, guid: file.bunny_stream.video_id };
    };

    const verify = async (): Promise<void> => {
        await app.get(PrismaService).processQueue.updateMany({ where: { type: ProcessType.UPLOAD_VERIFICATION }, data: { availableAt: new Date(0) } });
        await drainQueue(app, [ProcessType.UPLOAD_VERIFICATION]);
    };

    it("moves a file through processing to available as its provider prepares it", async () => {
        await bunny();

        const { uuid, guid } = await bunnyFile();

        expect((await request("GET", `/v1/files/${uuid}`)).body).toMatchObject({ status: "pending_upload", expires_at: expect.any(String) });

        fake.videos.get(guid)!.status = 2;
        await verify();
        expect((await request("GET", `/v1/files/${uuid}`)).body).toMatchObject({ status: "processing" });
        expect((await request("GET", `/v1/files/${uuid}`)).body).not.toHaveProperty("expires_at");

        Object.assign(fake.videos.get(guid)!, { status: 4, content: Buffer.from("v"), availableResolutions: "360p", hasMP4Fallback: true });
        await verify();
        expect((await request("GET", `/v1/files/${uuid}`)).body).toMatchObject({ status: "available" });
        expect((await outboxEvents(app)).find((event) => event.name === "file_available")!.payload).toMatchObject({ renditions: [{ key: "original" }, { key: "play_360p" }] });
    });

    it("fails a file the provider gave up on, once, and publishes file_failed", async () => {
        await bunny();

        const { uuid, guid } = await bunnyFile();

        fake.videos.get(guid)!.status = 5;
        await verify();

        expect((await request("GET", `/v1/files/${uuid}`)).body).toMatchObject({ status: "failed", failure_reason: "provider_processing_failed" });
        expect((await outboxEvents(app)).filter((event) => event.name === "file_failed").map((event) => event.payload)).toEqual([expect.objectContaining({ file: expect.objectContaining({ uuid }), failure: { reason_code: "provider_processing_failed", message: expect.any(String) } })]);
        expect(await app.get(PrismaService).processQueue.findFirstOrThrow({ where: { type: ProcessType.UPLOAD_VERIFICATION } })).toMatchObject({ status: ProcessStatus.COMPLETED });
    });

    it("makes available a failed file the provider has prepared since, once, with its renditions, through a synchronisation and through a refresh", async () => {
        await bunny();

        for (const recover of [
            async () => {
                await request("POST", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/sync`);
                await drainQueue(app, [ProcessType.LIBRARY_SYNC, ProcessType.LIBRARY_SYNC_PAGE]);
            },
            async (uuid: string) => await request("POST", `/v1/files/${uuid}/refresh`),
        ]) {
            const { uuid, guid } = await bunnyFile();
            const available = async () => (await outboxEvents(app)).filter((event) => event.name === "file_available" && (event.payload as { file: { uuid: string } }).file.uuid === uuid);

            fake.videos.get(guid)!.status = 5;
            await verify();
            fake.videos.get(guid)!.status = 3;
            await recover(uuid);
            expect((await request("GET", `/v1/files/${uuid}`)).body).toMatchObject({ status: "failed" });

            Object.assign(fake.videos.get(guid)!, { status: 4, content: Buffer.from("v"), availableResolutions: "360p", hasMP4Fallback: true });
            await recover(uuid);
            await recover(uuid);

            const { body } = await request("GET", `/v1/files/${uuid}`);

            expect(body).toMatchObject({ status: "available" });
            expect(body).not.toHaveProperty("failure_reason");
            expect((await available()).map((event) => event.payload)).toEqual([expect.objectContaining({ renditions: [expect.objectContaining({ key: "original" }), expect.objectContaining({ key: "play_360p" })] })]);
        }
    });

    it("never brings back a file whose content was refused or never arrived, whatever the provider says", async () => {
        await bunny();

        for (const left of [{ status: "failed" as const, failureReason: "upload_rejected" }, { status: "expired" as const, failureReason: null }]) {
            const { uuid, guid } = await bunnyFile();

            await app.get(PrismaService).file.update({ where: { uuid }, data: left });
            Object.assign(fake.videos.get(guid)!, { status: 4, content: Buffer.from("v"), availableResolutions: "360p", hasMP4Fallback: true });
            await request("POST", `/v1/files/${uuid}/refresh`);

            expect((await request("GET", `/v1/files/${uuid}`)).body).toMatchObject({ status: left.status });
        }
    });

    it("expires an upload whose content did not arrive in time, removes what the provider reserved and publishes file_expired", async () => {
        await bunny();

        const { uuid, guid } = await bunnyFile();
        const prisma = app.get(PrismaService);

        await prisma.file.update({ where: { uuid }, data: { expiresAt: new Date(Date.now() - 60_000) } });
        await prisma.processQueue.deleteMany({ where: { type: ProcessType.UPLOAD_VERIFICATION } });

        const retention = await prisma.processQueue.create({ data: { type: ProcessType.RETENTION_CLEANUP, status: ProcessStatus.PROCESSING, details: { target: "upload" } } });

        await app.get(RetentionRunner).run(retention);
        await verify();

        expect((await request("GET", `/v1/files/${uuid}`)).body).toMatchObject({ status: "expired" });
        expect(fake.videos.has(guid)).toBe(false);
        expect((await outboxEvents(app)).filter((event) => event.name === "file_expired").map((event) => event.payload)).toEqual([expect.objectContaining({ file: expect.objectContaining({ uuid }), expired_at: expect.any(String) })]);
    });

    it("never announces a file as available without its renditions: a failure to read them is tried again", async () => {
        await bunny();

        const { uuid, guid } = await bunnyFile();

        Object.assign(fake.videos.get(guid)!, { status: 4, content: Buffer.from("v"), availableResolutions: "360p", hasMP4Fallback: true });

        const prisma = app.get(PrismaService);
        const file = await prisma.file.findUniqueOrThrow({ where: { uuid }, include: { library: true } });
        const library = await app.get(LibraryResolver).openRow(file.library);
        const state = await library.provider.stat(library.context, file.providerRef);

        fake.videoReadStatus = 500;
        await expect(app.get(FileStateService).apply(library, file, state)).rejects.toMatchObject({ code: "provider_unavailable" });
        expect((await prisma.file.findUniqueOrThrow({ where: { uuid } })).status).toBe("pending_upload");
        expect((await outboxEvents(app)).map((event) => event.name)).not.toContain("file_available");

        fake.videoReadStatus = null;
        expect(await app.get(FileStateService).apply(library, file, state)).toBe("available");
    });

    it("publishes file_available once when two workers read the same provider apart", async () => {
        await bunny();

        const { uuid, guid } = await bunnyFile();

        Object.assign(fake.videos.get(guid)!, { status: 4, content: Buffer.from("v") });

        const prisma = app.get(PrismaService);
        const file = await prisma.file.findUniqueOrThrow({ where: { uuid }, include: { library: true } });
        const library = await app.get(LibraryResolver).openRow(file.library);
        const state = await library.provider.stat(library.context, file.providerRef);
        const outcomes = await Promise.all([1, 2, 3].map(async () => await app.get(FileStateService).apply(library, file, state)));

        expect(outcomes.filter((one) => one === "available")).toHaveLength(1);
        expect((await outboxEvents(app)).filter((event) => event.name === "file_available")).toHaveLength(1);
    });

    it("writes the row before the provider reserves, and leaves nothing behind when the provider fails", async () => {
        await bunny();
        writeSecret("bunny-stream-key", "a-key-the-provider-refuses");

        const prisma = app.get(PrismaService);

        app.get(LibraryResolver).forget((await prisma.library.findFirstOrThrow()).id);
        await new Promise((resolve) => setTimeout(resolve, 50));

        const refused = await request("POST", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/files`, { name: "Lesson.mp4", media_type: "video/mp4" });

        expect(refused.status).toBe(502);
        expect(await prisma.file.count()).toBe(0);
        expect((await outboxEvents(app)).map((event) => event.name)).not.toContain("file_created");
    });

    it("takes the content of one upload from one request at a time", async () => {
        await request("POST", "/v1/libraries/local", { name: "Media", local: { directory: "media" } });

        const created = await request("POST", "/v1/libraries/local/media/files", { name: "a.mp4", media_type: "video/mp4" });
        const token = new URL(String((created.body!.upload as { url: string }).url)).pathname.split("/").pop()!;
        const slow = new PassThrough();
        const first = app.get(UploadsService).receive(token, slow, null, "video/mp4");

        await new Promise((resolve) => setTimeout(resolve, 100));
        expect(await request("PUT", `/v1/uploads/${token}`, Buffer.from("second"), null, { "content-type": "video/mp4" })).toMatchObject({ status: 409, body: { code: "upload_in_progress" } });

        slow.end(Buffer.from("first"));
        expect(await first).toMatchObject({ status: "available" });
        expect(await request("PUT", `/v1/uploads/${token}`, Buffer.from("third"), null, { "content-type": "video/mp4" })).toMatchObject({ status: 404 });
    });

    it("hands an upload back when its transfer fails, so that it can be sent again", async () => {
        await request("POST", "/v1/libraries/local", { name: "Media", local: { directory: "media" } });

        const created = await request("POST", "/v1/libraries/local/media/files", { name: "a.mp4", media_type: "video/mp4" });
        const token = new URL(String((created.body!.upload as { url: string }).url)).pathname.split("/").pop()!;
        const broken = new PassThrough();
        setTimeout(() => broken.destroy(new Error("the client went away")), 50);
        await expect(app.get(UploadsService).receive(token, broken, null, "video/mp4")).rejects.toThrow();
        expect(broken.destroyed).toBe(true);
        expect(await request("PUT", `/v1/uploads/${token}`, Buffer.from("again"), null, { "content-type": "video/mp4" })).toMatchObject({ status: 200, body: { status: "available" } });
    });
});
