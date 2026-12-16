import { createHmac } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { ProcessStatus, ProcessType } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaService } from "../../src/database/prisma.service";
import { FileManagerWorker } from "../../src/modules/worker/file-manager.worker";
import { FAKE_BUNNY, FakeBunny } from "../support/fake-bunny";
import { drainQueue } from "../support/queue-drain";
import { createTestApplication, outboxEvents, resetDatabase, writeKeys, writeSecret } from "../support/test-application";
import type { TestKey } from "../support/types/test-application.types";

describe("the background work", () => {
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
    });

    const request = async (method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: unknown, headers: Record<string, string> = {}) => {
        const response = await app.inject({ method, url, headers: { ...admin.header, ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers }, payload: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });

        return { status: response.statusCode, body: response.body ? JSON.parse(response.body) as Record<string, unknown> : null };
    };

    const writeOutside = (library: string, key: string, content: string) => {
        const target = path.join(process.env.LOCAL_STORAGE_ROOT!, library, ...key.split("/"));

        mkdirSync(path.dirname(target), { recursive: true });
        writeFileSync(target, content);
    };

    it("adopts what was created outside as imported, never as created or newly available, publishes only real differences and does not bring back deleted files", async () => {
        await request("POST", "/v1/libraries/local", { name: "Synchronised", local: { directory: "sync" } });
        writeOutside("sync", "lectures/intro.mp4", "intro");
        writeOutside("sync", "notes.pdf", "notes");

        for (let index = 1; index <= 5; index++) writeOutside("sync", `kept/${index}.txt`, `kept ${index}`);

        const task = await request("POST", "/v1/libraries/local/sync/sync");

        expect(task.status).toBe(202);
        await drainQueue(app);

        expect((await request("GET", `/v1/tasks/${String(task.body!.uuid)}`)).body).toMatchObject({ status: "completed", outcome: "clean", result: { created: 7, updated: 0, deleted: 0 } });

        const files = (await request("GET", "/v1/libraries/local/sync/files?folder=lectures")).body!.data as { uuid: string; name: string; folder: string | null; media_type: string }[];

        expect(files.map((file) => [file.name, file.folder, file.media_type])).toEqual([["intro.mp4", "lectures", "video/mp4"]]);

        const intro = files.find((file) => file.name === "intro.mp4")!;

        expect((await request("DELETE", `/v1/files/${intro.uuid}`)).status).toBe(204);
        writeOutside("sync", "lectures/intro.mp4", "intro again");
        rmSync(path.join(process.env.LOCAL_STORAGE_ROOT!, "sync", "notes.pdf"));

        const second = await request("POST", "/v1/libraries/local/sync/sync");

        await drainQueue(app);

        expect((await request("GET", `/v1/tasks/${String(second.body!.uuid)}`)).body).toMatchObject({ status: "completed", outcome: "clean", result: { created: 0, deleted: 1 } });
        expect(((await request("GET", "/v1/libraries/local/sync/files")).body!.data as { name: string }[]).map((file) => file.name).sort()).toEqual(["1.txt", "2.txt", "3.txt", "4.txt", "5.txt"]);

        const names = (await outboxEvents(app)).map((event) => event.name);

        expect(names.filter((name) => name === "library_synchronised")).toHaveLength(2);
        expect(names.filter((name) => name === "file_imported")).toHaveLength(7);
        expect(names.filter((name) => name === "file_created" || name === "file_available")).toHaveLength(0);
        expect(names.filter((name) => name === "file_deleted")).toHaveLength(2);

        const imported = (await outboxEvents(app)).filter((event) => event.name === "file_imported").map((event) => event.payload as { file: { name: string } });

        expect(imported.find((one) => one.file.name === "notes.pdf")).toMatchObject({ file: { name: "notes.pdf", status: "available" }, renditions: [{ kind: "original" }], attachments: [] });
    });

    it("keeps a pending file that the synchronisation does not find, because its content is still arriving", async () => {
        await request("POST", "/v1/libraries/local", { name: "Arriving", local: { directory: "arriving" } });

        const created = await request("POST", "/v1/libraries/local/arriving/files", { name: "arriving.mp4", media_type: "video/mp4" });
        const uuid = (created.body!.file as { uuid: string }).uuid;

        await new Promise((resolve) => setTimeout(resolve, 5));

        const task = await request("POST", "/v1/libraries/local/arriving/sync");

        await drainQueue(app, [ProcessType.LIBRARY_SYNC, ProcessType.LIBRARY_SYNC_PAGE]);

        expect((await request("GET", `/v1/tasks/${String(task.body!.uuid)}`)).body).toMatchObject({ status: "completed", result: { created: 0, deleted: 0 } });
        expect((await request("GET", `/v1/files/${uuid}`)).body).toMatchObject({ uuid, status: "pending_upload" });
        expect((await outboxEvents(app)).map((event) => event.name)).not.toContain("file_deleted");
    });

    it("answers with the running synchronisation instead of starting a second one", async () => {
        await request("POST", "/v1/libraries/local", { name: "Synchronised", local: { directory: "sync" } });

        const first = await request("POST", "/v1/libraries/local/sync/sync");
        const second = await request("POST", "/v1/libraries/local/sync/sync");

        expect(second.body!.uuid).toBe(first.body!.uuid);
    });

    it("checks an upload the provider did not announce, again within seconds while it is new", async () => {
        await request("POST", "/v1/libraries/local", { name: "Media", local: { directory: "media" } });

        const created = await request("POST", "/v1/libraries/local/media/files", { name: "a.mp4", media_type: "video/mp4" });
        const uuid = (created.body!.file as { uuid: string }).uuid;

        expect(await drainQueue(app, [ProcessType.UPLOAD_VERIFICATION])).toEqual([expect.objectContaining({ result: "notYet" })]);
        expect((await request("GET", `/v1/files/${uuid}`)).body).toMatchObject({ status: "pending_upload" });

        const waiting = await app.get(PrismaService).processQueue.findFirstOrThrow({ where: { type: ProcessType.UPLOAD_VERIFICATION } });

        expect(waiting.availableAt.getTime() - Date.now()).toBeLessThanOrEqual(8000);

        writeOutside("media", `files/${uuid}/content`, "arrived by another way");

        await app.get(PrismaService).processQueue.updateMany({ data: { availableAt: new Date() } });

        expect(await drainQueue(app, [ProcessType.UPLOAD_VERIFICATION])).toEqual([expect.objectContaining({ result: "succeeded", reason: "available" })]);
        expect((await request("GET", `/v1/files/${uuid}`)).body).toMatchObject({ status: "available", size_bytes: 22 });
    });

    it("turns a signed notice of Bunny Stream into the state read from Bunny", async () => {
        writeSecret("bunny-stream-key", FAKE_BUNNY.streamApiKey);

        const settings = { api_url: `${fake.base}/stream-api`, tus_url: `${fake.base}/tusupload`, cdn_hostname: fake.base.replace("http://", ""), cdn_scheme: "http" };

        expect((await request("POST", "/v1/libraries/bunny-stream", { name: "Videos", bunny_stream: { library_id: FAKE_BUNNY.libraryId, ...settings } })).status).toBe(201);
        expect((await request("PUT", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/credentials`, { credentials: { api_key: "secret:bunny-stream-key", webhook_secret: "webhook-secret-example" } })).body).toMatchObject({ fields: [{ name: "api_key", source: "reference", last4: null }, { name: "webhook_secret", source: "value" }] });

        const created = await request("POST", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/files`, { name: "Lesson", media_type: "video/mp4" });
        const file = created.body!.file as { uuid: string; status: string };
        const upload = created.body!.upload as { protocol: string };
        const guid = [...fake.videos.keys()].pop()!;

        expect(upload.protocol).toBe("tus");
        await fetch(`${fake.base}/stream-api/library/${FAKE_BUNNY.libraryId}/videos/${guid}`, { method: "PUT", headers: { accesskey: FAKE_BUNNY.streamApiKey }, body: "encoded video" });

        const notice = JSON.stringify({ VideoLibraryId: Number(FAKE_BUNNY.libraryId), VideoGuid: guid, Status: 3 });
        const signature = createHmac("sha256", "webhook-secret-example").update(notice).digest("hex");
        const url = `/v1/providers/bunny-stream/webhooks/${FAKE_BUNNY.libraryId}`;
        const forged = await app.inject({ method: "POST", url, headers: { "content-type": "application/json", "x-bunnystream-signature": "0".repeat(64) }, payload: notice });
        const signed = await app.inject({ method: "POST", url, headers: { "content-type": "application/json", "x-bunnystream-signature": signature }, payload: notice });

        expect(forged.statusCode).toBe(401);
        expect((await app.inject({ method: "POST", url: `/v1/providers/s3/webhooks/${FAKE_BUNNY.libraryId}`, headers: { "content-type": "application/json", "x-bunnystream-signature": signature }, payload: notice })).statusCode).toBe(404);
        expect(signed.statusCode).toBe(202);

        await drainQueue(app, [ProcessType.PROVIDER_NOTIFICATION]);

        expect((await request("GET", `/v1/files/${file.uuid}?include=renditions`)).body).toMatchObject({ status: "available", media: { duration_seconds: 12.5 }, bunny_stream: { video_id: guid }, renditions: [{ key: "original" }, { key: "play_240p" }, { key: "play_360p" }] });

        const credentialRows = await app.get(PrismaService).libraryCredential.findMany();

        expect(credentialRows.find((row) => row.name === "webhook_secret")!.ciphertext).not.toBeNull();
        expect(Buffer.from(credentialRows.find((row) => row.name === "webhook_secret")!.ciphertext!).toString("utf8")).not.toContain("webhook-secret-example");
    });

    it("runs a large batch as a task and moves its counters", async () => {
        await request("POST", "/v1/libraries/local", { name: "Media", local: { directory: "media" } });

        const uuids: string[] = [];

        for (let index = 0; index < 101; index++) {
            uuids.push(((await request("POST", "/v1/libraries/local/media/files", { name: `f${index}.mp4`, media_type: "video/mp4" })).body!.file as { uuid: string }).uuid);
        }

        const task = await request("POST", "/v1/files/batch/delete", { uuids });

        expect(task.status).toBe(202);
        await drainQueue(app, [ProcessType.BATCH_DELETE]);
        expect((await request("GET", `/v1/tasks/${String(task.body!.uuid)}`)).body).toMatchObject({ status: "completed", progress: { total: 101, done: 101, failed: 0 }, result: { deleted: 101 } });
    });

    it("removes what passed its retention, in every target", async () => {
        const prisma = app.get(PrismaService);
        const old = new Date(Date.now() - 400 * 86_400_000);

        await prisma.$transaction([
            prisma.$executeRaw`SET LOCAL session_replication_role = replica`,
            prisma.processQueue.create({ data: { type: ProcessType.UPLOAD_VERIFICATION, status: ProcessStatus.COMPLETED, details: {}, updatedAt: old } }),
            prisma.providerCall.create({ data: { provider: "local", operation: "put_object", status: "completed", createdAt: old } }),
            prisma.auditLog.create({ data: { subject: "key:admin", action: "create_file", target: "media", result: "ok", createdAt: old } }),
            prisma.deletedRecord.create({ data: { modelName: "file", key: "1:x", deletedAt: old, expiresAt: old } }),
        ]);

        const inbox = (messageId: string, status: string, createdAt: Date) => ({ namespace: "example", serviceId: "file-manager", messageId, type: "example.issue_read_grant", payloadJson: {}, status, createdAt });

        await prisma.resilientMqInboxEvent.createMany({ data: [inbox("done-old", "DONE", old), inbox("done-new", "DONE", new Date()), inbox("failed-old", "ERROR", old)] });
        await prisma.processQueue.createMany({ data: ["finished_job", "provider_call", "audit_entry", "deleted_record", "received_message"].map((target) => ({ type: ProcessType.RETENTION_CLEANUP, status: ProcessStatus.PENDING, details: { target } })) });

        await drainQueue(app, [ProcessType.RETENTION_CLEANUP]);

        expect(await prisma.providerCall.count()).toBe(0);
        expect(await prisma.auditLog.count({ where: { createdAt: old } })).toBe(0);
        expect(await prisma.deletedRecord.count()).toBe(0);
        expect(await prisma.processQueue.count({ where: { type: ProcessType.UPLOAD_VERIFICATION } })).toBe(0);
        expect((await prisma.resilientMqInboxEvent.findMany({ orderBy: { messageId: "asc" } })).map((row) => row.messageId)).toEqual(["done-new", "failed-old"]);
    });

    it("publishes notification_generated when a job ends in FAILED, and closes its task", async () => {
        const prisma = app.get(PrismaService);
        const task = await prisma.task.create({ data: { uuid: "84655405-73b4-40cc-8774-c8105ffd94ce", kind: "library_sync", createdBy: "key:admin" } });
        const job = await prisma.processQueue.create({ data: { type: ProcessType.LIBRARY_SYNC_PAGE, status: ProcessStatus.PROCESSING, lockedBy: (app.get(FileManagerWorker) as unknown as { workerId: string }).workerId, details: { taskUuid: task.uuid, libraryId: "1", cursor: null, page: 1, startedAt: new Date().toISOString() } } });
        const worker = app.get(FileManagerWorker) as unknown as { saveResult(process: unknown, update: unknown): Promise<void> };

        await worker.saveResult(job, { id: job.id, status: ProcessStatus.FAILED, attempts: 6, details: job.details, lastError: "boom" });

        const events = await outboxEvents(app);

        expect(events).toEqual([expect.objectContaining({ name: "notification_generated", payload: expect.objectContaining({ notification: expect.objectContaining({ kind: "file_manager_job_failed", details: expect.objectContaining({ job_type: "LIBRARY_SYNC_PAGE", task_uuid: task.uuid, attempts: 6 }) }) }) })]);
        expect((await prisma.task.findUniqueOrThrow({ where: { uuid: task.uuid } })).status).toBe("failed");
    });

    it("gives up on a job that keeps asking to be tried again once it reaches the attempt ceiling", () => {
        const worker = app.get(FileManagerWorker) as unknown as { maxAttempts: number; buildProcessUpdate(process: unknown, outcome: unknown): { status: ProcessStatus; attempts: number } };
        const job = (attempts: number) => ({ id: 1, type: ProcessType.RETENTION_CLEANUP, status: ProcessStatus.PROCESSING, attempts, details: {} });
        const retry = { id: 1, result: "retry", error: new Error("The service it calls failed") };

        expect(worker.buildProcessUpdate(job(0), retry)).toMatchObject({ status: ProcessStatus.RETRYING, attempts: 1 });
        expect(worker.buildProcessUpdate(job(worker.maxAttempts - 1), retry)).toMatchObject({ status: ProcessStatus.FAILED, attempts: worker.maxAttempts });
    });

    it("answers an order whose job ran out of attempts, once", async () => {
        const prisma = app.get(PrismaService);
        const details = { orderUuid: "4e5f6a7b-8c9d-4e0f-9a1b-2c3d4e5f6a7b", request: { uuid: "5f6a7b8c-9d0e-4f1a-8b2c-3d4e5f6a7b8c", reference: "example-100001" }, requester: "example-requester", signer: null, fileUuid: "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", rendition: "audio", expiresInSeconds: null, maxUses: null };
        const job = await prisma.processQueue.create({ data: { type: ProcessType.ISSUE_READ_GRANT, status: ProcessStatus.PROCESSING, lockedBy: (app.get(FileManagerWorker) as unknown as { workerId: string }).workerId, details } });
        const worker = app.get(FileManagerWorker) as unknown as { saveResult(process: unknown, update: unknown): Promise<void> };

        await worker.saveResult(job, { id: job.id, status: ProcessStatus.FAILED, attempts: 10, details: job.details, lastError: "ProviderError: no answer" });
        await expect(worker.saveResult(job, { id: job.id, status: ProcessStatus.FAILED, attempts: 10, details: job.details, lastError: "ProviderError: no answer" })).rejects.toThrow("lease");

        const answers = (await outboxEvents(app)).filter((event) => event.name === "read_grant_refused");

        expect(answers).toHaveLength(1);
        expect(answers[0]!.payload).toMatchObject({ request: details.request, requester: "example-requester", file: { uuid: details.fileUuid }, failure: { reason_code: "retries_exhausted", retryable: true } });
    });

    it("answers a read_attachment whose job ran out of attempts with what the order named, once", async () => {
        const prisma = app.get(PrismaService);
        const details = { orderUuid: "6a7b8c9d-0e1f-4a2b-9c3d-4e5f6a7b8c9d", request: { uuid: "7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d0e", reference: "example-100002" }, requester: "example-requester", signer: null, fileUuid: "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", attachment: { kind: "caption", language: "es", origin: "manual" } };
        const job = await prisma.processQueue.create({ data: { type: ProcessType.READ_ATTACHMENT, status: ProcessStatus.PROCESSING, lockedBy: (app.get(FileManagerWorker) as unknown as { workerId: string }).workerId, details } });
        const worker = app.get(FileManagerWorker) as unknown as { saveResult(process: unknown, update: unknown): Promise<void> };

        await worker.saveResult(job, { id: job.id, status: ProcessStatus.FAILED, attempts: 10, details: job.details, lastError: "ProviderError: no answer" });
        await expect(worker.saveResult(job, { id: job.id, status: ProcessStatus.FAILED, attempts: 10, details: job.details, lastError: "ProviderError: no answer" })).rejects.toThrow("lease");

        const answers = (await outboxEvents(app)).filter((event) => event.name === "attachment_read_refused");

        expect(answers).toHaveLength(1);
        expect(answers[0]!.payload).toMatchObject({ request: details.request, requester: "example-requester", file: { uuid: details.fileUuid }, attachment: { kind: "caption", language: "es", origin: "manual" }, failure: { reason_code: "retries_exhausted", retryable: true } });
    });
});
