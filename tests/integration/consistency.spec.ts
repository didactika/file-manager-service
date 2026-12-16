import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { ProcessStatus, ProcessType } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaService } from "../../src/database/prisma.service";
import { IssueReadGrantRunner } from "../../src/modules/grants/issue-read-grant.runner";
import { OrderAnswers } from "../../src/modules/orders/order-answers";
import { UndeliverableAnswers } from "../../src/modules/worker/undeliverable-answers";
import { FAKE_BUNNY, FakeBunny } from "../support/fake-bunny";
import { drainQueue } from "../support/queue-drain";
import { createTestApplication, outboxEvents, resetDatabase, writeKeys, writeSecret } from "../support/test-application";
import type { TestKey } from "../support/types/test-application.types";

describe("consistency under concurrency, failures and revoked access", () => {
    let app: NestFastifyApplication;
    let keys: Record<string, TestKey>;
    const fake = new FakeBunny();

    const keySpecs = [{ id: "admin" }, { id: "editor", scopes: ["files:read", "files:write", "files:delete"], libraries: ["local/media"] }];

    beforeAll(async () => {
        process.env.WEBHOOK_RATE_LIMIT_PER_MINUTE = "5";
        process.env.ORDER_REQUESTER_LIBRARIES = "example-requester=local/media";
        await fake.start();
        keys = await writeKeys(keySpecs);
        app = await createTestApplication();
    });

    afterAll(async () => {
        await app.close();
        await fake.stop();
        delete process.env.WEBHOOK_RATE_LIMIT_PER_MINUTE;
        delete process.env.ORDER_REQUESTER_LIBRARIES;
    });

    beforeEach(async () => {
        await resetDatabase(app);
        fake.reset();
    });

    const request = async (method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: unknown, key: TestKey | null = keys.admin!, headers: Record<string, string> = {}) => {
        const raw = Buffer.isBuffer(body);
        const response = await app.inject({ method, url, headers: { ...(key ? key.header : {}), ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}), ...headers }, payload: body === undefined ? undefined : raw ? (body as Buffer) : JSON.stringify(body) });

        return { status: response.statusCode, body: response.body ? JSON.parse(response.body) as Record<string, unknown> : null };
    };

    const localFile = async (directory = "media", name = "a.mp4"): Promise<string> => {
        await request("POST", "/v1/libraries/local", { name: directory, local: { directory } });

        const created = await request("POST", `/v1/libraries/local/${directory}/files`, { name, media_type: "video/mp4" });

        await request("PUT", new URL(String((created.body!.upload as { url: string }).url)).pathname, Buffer.from("content"), null, { "content-type": "video/mp4" });

        return (created.body!.file as { uuid: string }).uuid;
    };

    const bunny = async (): Promise<string> => {
        writeSecret("bunny-stream-key", FAKE_BUNNY.streamApiKey);

        const settings = { api_url: `${fake.base}/stream-api`, tus_url: `${fake.base}/tusupload`, cdn_hostname: fake.base.replace("http://", ""), cdn_scheme: "http" };

        await request("POST", "/v1/libraries/bunny-stream", { name: "Videos", bunny_stream: { library_id: FAKE_BUNNY.libraryId, ...settings } });
        await request("PUT", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/credentials`, { credentials: { api_key: "secret:bunny-stream-key" } });

        const guid = "0f0e0d0c-0b0a-4908-8706-000000000001";

        fake.videos.set(guid, { guid, title: "Lesson 01", status: 4, length: 60, storageSize: 9, availableResolutions: "360p", hasMP4Fallback: true, captions: new Map(), content: Buffer.from("the video") });
        await request("POST", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/sync`);
        await drainQueue(app);

        return (await app.get(PrismaService).file.findFirstOrThrow()).uuid;
    };

    it("lets one of several writers that want an attachment only if it does not exist win", async () => {
        const uuid = await localFile();
        const answers = await Promise.all(Array.from({ length: 8 }, async (_, index) => await request("PUT", `/v1/files/${uuid}/attachments/caption/es`, { media_type: "text/vtt", content: `WEBVTT\n\nwriter ${index}\n` }, keys.admin!, { "if-none-match": "*" })));

        expect(answers.filter((one) => one.status === 201)).toHaveLength(1);
        expect(answers.filter((one) => one.status === 412)).toHaveLength(7);
        expect((await outboxEvents(app)).filter((event) => event.name === "attachment_stored")).toHaveLength(1);
    });

    it("undoes at the provider a batch of attachments that fails half way, and changes no sheet", async () => {
        const uuid = await bunny();
        const guid = "0f0e0d0c-0b0a-4908-8706-000000000001";
        const batch = await request("POST", `/v1/files/${uuid}/attachments/batch`, { items: [
            { kind: "caption", key: "es", media_type: "text/vtt", content: "WEBVTT\n" },
            { kind: "thumbnail", key: "small", media_type: "image/png", content: "aGVsbG8=", encoding: "base64" },
        ] });

        expect(batch.status).toBe(422);
        expect(fake.videos.get(guid)!.captions.has("es")).toBe(false);
        expect(await app.get(PrismaService).attachment.count()).toBe(0);
    });

    it("leaves an attachment it may have overwritten with an unknown content when a batch fails half way", async () => {
        const uuid = await bunny();

        expect((await request("PUT", `/v1/files/${uuid}/attachments/caption/es`, { media_type: "text/vtt", content: "WEBVTT\n\nfirst\n" })).status).toBe(201);

        const batch = await request("POST", `/v1/files/${uuid}/attachments/batch`, { items: [
            { kind: "caption", key: "es", media_type: "text/vtt", content: "WEBVTT\n\nsecond\n" },
            { kind: "thumbnail", key: "small", media_type: "image/png", content: "aGVsbG8=", encoding: "base64" },
        ] });

        expect(batch.status).toBe(422);
        expect((await request("GET", `/v1/files/${uuid}/attachments/caption/es`)).body).toMatchObject({ content_state: "unknown", sha256: null });
    });

    it("checks the key of whoever asked for a batch again when it runs", async () => {
        const uuid = await localFile();
        const items = Array.from({ length: 101 }, (_, index) => ({ uuid: index === 0 ? uuid : randomUUID(), changes: { name: "renamed.mp4" } }));
        const revoked = await request("POST", "/v1/files/batch/update", { items }, keys.editor!);
        const narrowed = await request("POST", "/v1/files/batch/update", { items }, keys.editor!);

        expect(revoked.status).toBe(202);

        await writeKeys([{ id: "admin" }]);
        await new Promise((resolve) => setTimeout(resolve, 1100));
        await drainQueue(app, [ProcessType.BATCH_UPDATE]);

        expect(await app.get(PrismaService).task.findUniqueOrThrow({ where: { uuid: String(revoked.body!.uuid) } })).toMatchObject({ status: "failed", failureReason: "requester_revoked" });
        expect(await app.get(PrismaService).task.findUniqueOrThrow({ where: { uuid: String(narrowed.body!.uuid) } })).toMatchObject({ status: "failed", failureReason: "requester_revoked" });
        expect((await app.get(PrismaService).file.findUniqueOrThrow({ where: { uuid } })).name).toBe("a.mp4");

        const again = await writeKeys([{ id: "admin" }, { id: "editor", scopes: ["files:read", "files:write"], libraries: ["local/media"] }]);
        const allowed = await request("POST", "/v1/files/batch/update", { items }, again.editor!);

        await writeKeys([{ id: "admin" }, { id: "editor", scopes: ["files:read"], libraries: ["local/media"] }]);
        await new Promise((resolve) => setTimeout(resolve, 1100));
        await drainQueue(app, [ProcessType.BATCH_UPDATE]);

        expect(await app.get(PrismaService).task.findUniqueOrThrow({ where: { uuid: String(allowed.body!.uuid) } })).toMatchObject({ status: "failed", failureReason: "scope_missing" });

        keys = await writeKeys(keySpecs);
        await new Promise((resolve) => setTimeout(resolve, 1100));
    });

    it("completes a batch partially when some of its items cannot be done, and counts each chunk once", async () => {
        const uuid = await localFile();
        const items = Array.from({ length: 101 }, (_, index) => ({ uuid: index === 0 ? uuid : randomUUID(), changes: { name: "renamed.mp4" } }));
        const task = await request("POST", "/v1/files/batch/update", { items });

        await drainQueue(app, [ProcessType.BATCH_UPDATE]);

        expect((await request("GET", `/v1/tasks/${String(task.body!.uuid)}`)).body).toMatchObject({ status: "completed", outcome: "partial", progress: { total: 101, done: 1, failed: 100 }, result: { updated: 1, not_found: 100 } });
    });

    it("refuses notices past the limit of one address and counts the refused ones instead of auditing each", async () => {
        await bunny();

        const statuses: number[] = [];

        for (let index = 0; index < 7; index++) statuses.push((await request("POST", `/v1/providers/bunny-stream/webhooks/${FAKE_BUNNY.libraryId}`, { VideoGuid: "x" }, null)).status);

        expect(statuses).toEqual([401, 401, 401, 401, 401, 429, 429]);
        expect(await app.get(PrismaService).noticeRejection.findMany()).toEqual([expect.objectContaining({ provider: "bunny-stream", externalId: FAKE_BUNNY.libraryId, count: 5 })]);
        expect(await app.get(PrismaService).auditLog.count({ where: { action: "receive_notice" } })).toBe(0);
    });

    it("runs the orders of a requester only on the libraries it is given", async () => {
        const reachable = await localFile("media");
        const other = await localFile("other", "b.mp4");
        const prisma = app.get(PrismaService);
        const order = (fileUuid: string) => ({ orderUuid: randomUUID(), request: { uuid: randomUUID(), reference: null }, requester: "example-requester", signer: null, fileUuid, rendition: "original", expiresInSeconds: null, maxUses: null });

        await prisma.processQueue.createMany({ data: [order(reachable), order(other)].map((details) => ({ type: ProcessType.ISSUE_READ_GRANT, status: ProcessStatus.PENDING, details, availableAt: new Date(0) })) });
        await drainQueue(app, [ProcessType.ISSUE_READ_GRANT]);

        expect((await outboxEvents(app)).filter((event) => event.name === "read_grant_issued").map((event) => (event.payload.file as { uuid: string }).uuid)).toEqual([reachable]);
        expect((await outboxEvents(app)).filter((event) => event.name === "read_grant_refused").map((event) => [(event.payload.file as { uuid: string }).uuid, (event.payload.failure as { reason_code: string }).reason_code])).toEqual([[other, "file_not_found"]]);
    });

    it("knows an order was answered after its answer left the outbox, and raises a notice for an answer nobody takes", async () => {
        const uuid = await localFile();
        const prisma = app.get(PrismaService);
        const details = { orderUuid: randomUUID(), request: { uuid: randomUUID(), reference: null }, requester: "example-requester", signer: null, fileUuid: uuid, rendition: "original", expiresInSeconds: null, maxUses: null };
        const job = await prisma.processQueue.create({ data: { type: ProcessType.ISSUE_READ_GRANT, status: ProcessStatus.PROCESSING, details } });

        expect(await app.get(IssueReadGrantRunner).run(job)).toMatchObject({ result: "succeeded" });

        const answer = await prisma.resilientMqOutboxEvent.findFirstOrThrow({ where: { messageId: OrderAnswers.uuidOf(details.orderUuid, "answer") } });

        expect(answer.propertiesJson).toMatchObject({ headers: { "x-file-manager-answer": "true" } });

        await prisma.resilientMqOutboxEvent.update({ where: { id: answer.id }, data: { status: "ERROR", attempt: 10, errorMessage: "returned as unroutable" } });
        expect(await app.get(UndeliverableAnswers).raise()).toBe(1);
        expect(await app.get(UndeliverableAnswers).raise()).toBe(1);
        expect((await outboxEvents(app)).filter((event) => event.name === "notification_generated").map((event) => event.payload)).toEqual([expect.objectContaining({ notification: expect.objectContaining({ kind: "order_answer_undeliverable", details: expect.objectContaining({ answer_uuid: answer.messageId, attempts: 10 }) }) })]);

        await prisma.resilientMqOutboxEvent.deleteMany();
        expect(await app.get(IssueReadGrantRunner).run(job)).toMatchObject({ result: "succeeded", reason: "already answered" });
        expect(await prisma.accessGrant.count()).toBe(1);
    });

    it("answers a list with renditions from what the files keep, without asking the provider again", async () => {
        await bunny();

        const before = fake.requests.length;
        const list = await request("GET", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/files?include=renditions`);

        await request("GET", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/files?include=renditions`);

        expect((list.body!.data as { renditions: { key: string }[] }[])[0]!.renditions.map((one) => one.key)).toEqual(["original", "play_360p"]);
        expect(fake.requests.slice(before)).toEqual([]);
    });
});
