import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { ConfigService } from "@nestjs/config";
import { ProcessType } from "@prisma/client";
import { connect, type Channel, type ChannelModel } from "amqplib";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaService } from "../../src/database/prisma.service";
import { AuditService } from "../../src/modules/audit/audit.service";
import { ReadAttachmentRunner } from "../../src/modules/attachments/read-attachment.runner";
import { StoreAttachmentRunner } from "../../src/modules/attachments/store-attachment.runner";
import { EventStores } from "../../src/modules/events/event-stores";
import EventCrypto from "../../src/modules/events/security/event-crypto";
import { MessageGuard } from "../../src/modules/events/security/message-guard";
import { MessageKeys } from "../../src/modules/events/security/message-keys";
import { MessageSigner } from "../../src/modules/events/security/message-signer";
import { GrantsService } from "../../src/modules/grants/grants.service";
import { IssueReadGrantRunner } from "../../src/modules/grants/issue-read-grant.runner";
import { RevokeReadGrantRunner } from "../../src/modules/grants/revoke-read-grant.runner";
import { OrderAnswers } from "../../src/modules/orders/order-answers";
import { OrderSubscriberService } from "../../src/modules/orders/order-subscriber.service";
import { ObjectStoreProvider } from "../../src/modules/providers/core/object-store.provider";
import { ProviderError } from "../../src/modules/providers/core/provider.error";
import { ProcessQueueService } from "../../src/modules/queue/process-queue.service";
import { encryptionKeyFiles, signingKeyFiles } from "../support/message-keys";
import { drainQueue } from "../support/queue-drain";
import { createTestApplication, outboxEvents, resetDatabase, writeKeys } from "../support/test-application";
import type { TestKey } from "../support/types/test-application.types";

const BROKER = process.env.TEST_RABBITMQ_URL ?? "amqp://guest:guest@127.0.0.1:55672";
const EXCHANGE = "events-orders-test";
const NAMESPACE = "file-manager";

describe("the orders", () => {
    const sealing = encryptionKeyFiles("example-requester");
    const signing = signingKeyFiles();
    let app: NestFastifyApplication;
    let admin: TestKey;
    let subscriber: OrderSubscriberService;
    let connection: ChannelModel;
    let channel: Channel;
    let queue: string;

    const signer = new MessageSigner(new MessageKeys(new ConfigService({ EVENT_SIGNING_KEY_FILE: signing.privateKey })));

    const send = (name: string, payload: Record<string, unknown>, signed = false): void => {
        const type = `${NAMESPACE}.${name}`;
        const messageId = String(payload.uuid ?? randomUUID());
        const headers = signed ? signer.headersFor({ type, messageId, payload }) : {};

        channel.publish(EXCHANGE, type, Buffer.from(JSON.stringify(payload)), { type, messageId, contentType: "application/json", persistent: true, headers });
    };

    const until = async (check: () => Promise<boolean>): Promise<void> => {
        for (let wait = 0; wait < 100; wait++) {
            if (await check()) return;

            await new Promise((resolve) => setTimeout(resolve, 100));
        }

        throw new Error("The condition was not met in time");
    };

    const done = async (count: number): Promise<void> => {
        await until(async () => (await app.get(PrismaService).resilientMqInboxEvent.count({ where: { status: "DONE" } })) === count);
    };

    const request = async (method: "POST" | "PUT", url: string, body: unknown, headers: Record<string, string> = {}) => {
        const raw = Buffer.isBuffer(body);
        const response = await app.inject({ method, url, headers: { ...admin.header, ...(raw ? {} : { "content-type": "application/json" }), ...headers }, payload: raw ? (body as Buffer) : JSON.stringify(body) });

        return response.body ? JSON.parse(response.body) as Record<string, unknown> : {};
    };

    const file = async (name: string, mediaType: string, content?: string): Promise<string> => {
        const created = await request("POST", "/v1/libraries/local/media/files", { name, media_type: mediaType });

        if (content !== undefined) await request("PUT", new URL((created.upload as { url: string }).url).pathname, Buffer.from(content), { "content-type": mediaType });

        return (created.file as { uuid: string }).uuid;
    };

    const envelope = (fileUuid: string, requester = "example-requester") => ({
        uuid: randomUUID(),
        fired_at: new Date().toISOString(),
        request: { uuid: randomUUID(), reference: "example-requester-0042" },
        requester,
        file: { uuid: fileUuid },
    });

    const answers = async (name: string) => (await outboxEvents(app)).filter((event) => event.name === name).map((event) => event.payload);

    const caption = async (fileUuid: string, key: string, language: string | null, origin: "manual" | "generated", content: string): Promise<void> => {
        await request("PUT", `/v1/files/${fileUuid}/attachments/caption/${key}`, { media_type: "text/vtt", label: `Caption ${key}`, language, origin, content });
    };

    const answerTo = async (name: string, order: { request: { uuid: string } }): Promise<Record<string, unknown>> => {
        const found = (await answers(name)).find((one) => (one.request as { uuid: string }).uuid === order.request.uuid);

        if (!found) throw new Error(`The order of the request ${order.request.uuid} has no ${name}`);

        return found;
    };

    const keyRead = async (order: { request: { uuid: string } }): Promise<string> => ((await answerTo("attachment_read", order)).attachment as { key: string }).key;

    beforeAll(async () => {
        process.env.EVENT_RECIPIENT_KEYS_FILE = sealing.recipients;
        admin = (await writeKeys([{ id: "admin" }])).admin!;
        app = await createTestApplication();
        queue = `file-manager.orders.test-${randomUUID().slice(0, 8)}`;

        const config = new ConfigService({
            RABBITMQ_URL: BROKER,
            EVENT_EXCHANGE: EXCHANGE,
            EVENT_NAMESPACE: NAMESPACE,
            EVENT_SIGNATURE_CHECK: "verify",
            EVENT_TRUSTED_KEYS_FILE: signing.trusted,
            ORDER_QUEUE: queue,
            ORDER_RETRY_QUEUE: `${queue}-retry-queue`,
            ORDER_DEAD_LETTER_QUEUE: `${queue}-dead-letter-queue`,
            ORDER_PREFETCH: 4,
            ORDER_MAX_ATTEMPTS: 3,
            ORDER_RETRY_DELAY_MS: 200,
            RESILIENTMQ_METRICS_ENABLED: false,
        });

        subscriber = new OrderSubscriberService(config, new EventStores(config, app.get(PrismaService)), new MessageGuard(config, new MessageKeys(config)), app.get(ProcessQueueService), app.get(OrderAnswers));
        await subscriber.start();
        connection = await connect(BROKER);
        channel = await connection.createChannel();
    });

    afterAll(async () => {
        await subscriber.onApplicationShutdown();
        await channel.deleteQueue(queue);
        await channel.deleteQueue(`${queue}-retry-queue`);
        await channel.deleteQueue(`${queue}-dead-letter-queue`);
        await connection.close();
        await app.close();
        delete process.env.EVENT_RECIPIENT_KEYS_FILE;
    });

    beforeEach(async () => {
        await resetDatabase(app);
        await request("POST", "/v1/libraries/local", { name: "Media", local: { directory: "media" } });
    });

    afterEach(async () => {
        await until(async () => (await channel.checkQueue(queue)).messageCount === 0 && (await channel.checkQueue(`${queue}-retry-queue`)).messageCount === 0);
    });

    it("queues one job per issue_read_grant however often it arrives and answers it once, with an address sealed for the requester that works", async () => {
        const uuid = await file("lesson.mp4", "video/mp4", "the lesson");
        const order = { ...envelope(uuid), rendition: "original", expires_in_seconds: 3600, max_uses: 20 };
        const prisma = app.get(PrismaService);

        send("issue_read_grant", order);
        send("issue_read_grant", order);
        await done(1);
        await new Promise((resolve) => setTimeout(resolve, 300));

        expect(await prisma.processQueue.count({ where: { type: ProcessType.ISSUE_READ_GRANT } })).toBe(1);
        expect(await drainQueue(app, [ProcessType.ISSUE_READ_GRANT])).toEqual([expect.objectContaining({ result: "succeeded", reason: "granted original" })]);

        const [issued] = await answers("read_grant_issued");
        const grant = issued!.grant as { uuid: string; rendition: string; url: string; expires_at: string; max_uses: number };

        expect(issued).toMatchObject({ request: order.request, requester: "example-requester", file: { uuid } });
        expect(grant).toMatchObject({ rendition: "original", max_uses: 20 });
        expect(EventCrypto.isSealed(grant.url)).toBe(true);

        const opening = new MessageKeys(new ConfigService({ EVENT_ENCRYPTION_KEY_FILE: sealing.privateKey })).opening;
        const url = EventCrypto.open(grant.url, opening, `${NAMESPACE}.read_grant_issued\ngrant.url`);
        const redeemed = await app.get(GrantsService).redeem(url.split("/").pop()!);

        expect(url.startsWith("http://files.test/v1/content/")).toBe(true);
        expect(redeemed.kind).toBe("stream");

        const chunks: Buffer[] = [];

        for await (const chunk of (redeemed as { content: { stream: AsyncIterable<Buffer> } }).content.stream) chunks.push(Buffer.from(chunk));

        expect(Buffer.concat(chunks).toString()).toBe("the lesson");

        send("issue_read_grant", order);
        await new Promise((resolve) => setTimeout(resolve, 500));

        const job = await prisma.processQueue.findFirstOrThrow({ where: { type: ProcessType.ISSUE_READ_GRANT } });

        expect(await app.get(IssueReadGrantRunner).run(job)).toMatchObject({ result: "succeeded", reason: "already answered" });
        expect(await prisma.processQueue.count({ where: { type: ProcessType.ISSUE_READ_GRANT } })).toBe(1);
        expect(await answers("read_grant_issued")).toHaveLength(1);
        expect(await prisma.accessGrant.count()).toBe(1);
    });

    it("chooses the lightest rendition with audio and leaves the address in clear for a requester without a key", async () => {
        const uuid = await file("lesson.mp4", "video/mp4", "the lesson");

        send("issue_read_grant", { ...envelope(uuid, "reports"), rendition: "audio" });
        await done(1);
        await drainQueue(app, [ProcessType.ISSUE_READ_GRANT]);

        const [issued] = await answers("read_grant_issued");
        const grant = issued!.grant as { rendition: string; url: string; max_uses: number | null };

        expect(grant).toMatchObject({ rendition: "original", max_uses: null });
        expect(grant.url.startsWith("http://files.test/v1/content/")).toBe(true);
    });

    it("refuses a grant with the reason: no audio, a file that is not there, a rendition it does not have; waits for content that has not arrived", async () => {
        const notes = await file("notes.pdf", "application/pdf", "the notes");
        const pending = await file("pending.mp4", "video/mp4");
        const missing = randomUUID();

        send("issue_read_grant", { ...envelope(notes), rendition: "audio" });
        send("issue_read_grant", { ...envelope(missing), rendition: "original" });
        send("issue_read_grant", { ...envelope(pending), rendition: "original" });
        send("issue_read_grant", { ...envelope(notes), rendition: "720p" });
        await done(4);

        const outcomes = await drainQueue(app, [ProcessType.ISSUE_READ_GRANT]);
        const refused = async () => await answers("read_grant_refused");
        const byFile = async (uuid: string) => (await refused()).filter((one) => (one.file as { uuid: string }).uuid === uuid).map((one) => one.failure);

        expect(await byFile(notes)).toEqual(expect.arrayContaining([expect.objectContaining({ reason_code: "no_audio", retryable: false }), expect.objectContaining({ reason_code: "rendition_not_found", retryable: false })]));
        expect(await byFile(missing)).toEqual([expect.objectContaining({ reason_code: "file_not_found", retryable: false })]);
        expect(await byFile(pending)).toEqual([]);
        expect(outcomes.filter((one) => one.result === "notYet")).toEqual([expect.objectContaining({ reason: "the file is pending_upload", retryAfterMs: 30_000 })]);
        expect(await answers("read_grant_issued")).toHaveLength(0);
        expect(await app.get(PrismaService).accessGrant.count()).toBe(0);

        await app.get(PrismaService).file.update({ where: { uuid: pending }, data: { status: "failed", failureReason: "provider_processing_failed" } });
        await drainQueue(app, [ProcessType.ISSUE_READ_GRANT]);

        expect(await byFile(pending)).toEqual([expect.objectContaining({ reason_code: "file_not_available", retryable: false })]);
    });

    it("issues the grant of a file whose content arrives while its order waits", async () => {
        const created = await request("POST", "/v1/libraries/local/media/files", { name: "later.mp4", media_type: "video/mp4" });
        const uuid = (created.file as { uuid: string }).uuid;

        send("issue_read_grant", { ...envelope(uuid), rendition: "original" });
        await done(1);
        expect(await drainQueue(app, [ProcessType.ISSUE_READ_GRANT])).toEqual([expect.objectContaining({ result: "notYet" })]);
        expect(await answers("read_grant_refused")).toHaveLength(0);

        await request("PUT", new URL((created.upload as { url: string }).url).pathname, Buffer.from("arrived"), { "content-type": "video/mp4" });

        expect(await drainQueue(app, [ProcessType.ISSUE_READ_GRANT])).toEqual([expect.objectContaining({ result: "succeeded", reason: "granted original" })]);
        expect(await answers("read_grant_issued")).toEqual([expect.objectContaining({ file: { uuid } })]);
    });

    it("keeps a caption a person wrote and replaces a generated one, as generated_only says", async () => {
        const uuid = await file("lesson.mp4", "video/mp4", "the lesson");
        const prisma = app.get(PrismaService);
        const attachment = { kind: "caption", key: "caption-es", label: "Español (automatic)", language: "es", origin: "generated", media_type: "text/vtt", content: "WEBVTT\n\n00:00.000 --> 00:01.000\nHola\n", encoding: "utf-8" };

        await request("PUT", `/v1/files/${uuid}/attachments/caption/caption-es`, { media_type: "text/vtt", language: "es", origin: "manual", content: "WEBVTT\n\nwritten by a person\n" });

        const manual = { ...envelope(uuid), attachment, replace: "generated_only" };

        send("store_attachment", manual);
        await done(1);
        expect(await drainQueue(app, [ProcessType.STORE_ATTACHMENT])).toEqual([expect.objectContaining({ result: "succeeded", reason: "refused: manual_exists" })]);
        expect(await answers("attachment_refused")).toEqual([expect.objectContaining({ request: manual.request, requester: "example-requester", file: { uuid }, attachment: { kind: "caption", key: "caption-es" }, failure: expect.objectContaining({ reason_code: "manual_exists", retryable: false }) })]);
        expect(await prisma.attachment.findFirstOrThrow()).toMatchObject({ origin: "manual", sizeBytes: Buffer.byteLength("WEBVTT\n\nwritten by a person\n") });

        await request("PUT", `/v1/files/${uuid}/attachments/caption/caption-es`, { media_type: "text/vtt", language: "es", origin: "generated", content: "WEBVTT\n\nan older draft\n" });

        const generated = { ...envelope(uuid), attachment, replace: "generated_only" };

        send("store_attachment", generated);
        await done(2);
        expect(await drainQueue(app, [ProcessType.STORE_ATTACHMENT])).toEqual([expect.objectContaining({ result: "succeeded", reason: "replaced" })]);
        expect(await prisma.attachment.findFirstOrThrow()).toMatchObject({ origin: "generated", label: "Español (automatic)", sizeBytes: Buffer.byteLength(attachment.content) });

        const stored = await answers("attachment_stored");

        expect(stored.filter((one) => one.request)).toEqual([expect.objectContaining({ request: generated.request, requester: "example-requester", attachment: expect.objectContaining({ kind: "caption", key: "caption-es", origin: "generated" }) })]);
        expect(stored.filter((one) => !one.request).every((one) => !("requester" in one))).toBe(true);
    });

    it("stores when nothing is there, refuses an existing one with never and answers an invalid attachment at once", async () => {
        const uuid = await file("lesson.mp4", "video/mp4", "the lesson");
        const attachment = { kind: "caption", key: "caption-en", language: "en", origin: "generated", media_type: "text/vtt", content: "WEBVTT\n" };

        send("store_attachment", { ...envelope(uuid), attachment, replace: "never" });
        await done(1);
        await drainQueue(app, [ProcessType.STORE_ATTACHMENT]);
        send("store_attachment", { ...envelope(uuid), attachment, replace: "never" });
        send("store_attachment", { ...envelope(uuid), attachment: { ...attachment, language: "not a language" }, replace: "always" });
        send("store_attachment", { ...envelope(uuid), attachment, replace: "sometimes" });
        await done(4);
        await drainQueue(app, [ProcessType.STORE_ATTACHMENT]);

        expect(await answers("attachment_stored")).toEqual([expect.objectContaining({ requester: "example-requester", attachment: expect.objectContaining({ key: "caption-en" }) })]);
        expect((await answers("attachment_refused")).map((one) => (one.failure as { reason_code: string }).reason_code).sort()).toEqual(["exists", "invalid_attachment", "invalid_order"]);
        expect(await app.get(PrismaService).processQueue.count({ where: { type: ProcessType.STORE_ATTACHMENT } })).toBe(2);
        expect((await channel.checkQueue(`${queue}-dead-letter-queue`)).messageCount).toBe(0);
    });

    it("acts as the key that signed the order and writes it in the audit log", async () => {
        const uuid = await file("lesson.mp4", "video/mp4", "the lesson");
        const prisma = app.get(PrismaService);

        send("store_attachment", { ...envelope(uuid), attachment: { kind: "caption", key: "caption-fr", origin: "generated", media_type: "text/vtt", content: "WEBVTT\n" }, replace: "always" }, true);
        await done(1);

        expect((await prisma.processQueue.findFirstOrThrow({ where: { type: ProcessType.STORE_ATTACHMENT } })).details).toMatchObject({ signer: "example-signer", requester: "example-requester" });

        await drainQueue(app, [ProcessType.STORE_ATTACHMENT]);
        await app.get(AuditService).flush();

        expect(await prisma.auditLog.findMany({ where: { action: "put_attachment", targetUuid: uuid } })).toEqual([expect.objectContaining({ subject: "order:example-signer", target: "caption/caption-fr", targetUuid: uuid, result: "ok" })]);
        expect(await app.get(StoreAttachmentRunner).run(await prisma.processQueue.findFirstOrThrow({ where: { type: ProcessType.STORE_ATTACHMENT } }))).toMatchObject({ reason: "already answered" });
    });

    it("reads the caption a person wrote, named by its language or by its key, and answers once with its sheet and its content", async () => {
        const uuid = await file("lesson.mp4", "video/mp4", "the lesson");
        const prisma = app.get(PrismaService);
        const written = "WEBVTT\n\n00:00:01.000 --> 00:00:04.000\nBienvenidos al curso de introducción.\n";

        await caption(uuid, "es", "es", "manual", written);
        await caption(uuid, "en-auto", "en", "generated", "WEBVTT\n\n00:00:01.000 --> 00:00:04.000\nWelcome.\n");

        const byLanguage = { ...envelope(uuid), attachment: { kind: "caption", language: "es", origin: "manual" } };
        const byKey = { ...envelope(uuid), attachment: { kind: "caption", key: "en-auto" } };

        send("read_attachment", byLanguage);
        send("read_attachment", byLanguage);
        send("read_attachment", byKey);
        await done(2);
        await new Promise((resolve) => setTimeout(resolve, 300));

        expect(await prisma.processQueue.count({ where: { type: ProcessType.READ_ATTACHMENT } })).toBe(2);

        const outcomes = await drainQueue(app, [ProcessType.READ_ATTACHMENT]);

        expect(outcomes).toHaveLength(2);
        expect(outcomes).toEqual(expect.arrayContaining([
            expect.objectContaining({ result: "succeeded", reason: "read caption/es" }),
            expect.objectContaining({ result: "succeeded", reason: "read caption/en-auto" }),
        ]));
        expect(await answerTo("attachment_read", byLanguage)).toEqual({
            uuid: OrderAnswers.uuidOf(byLanguage.uuid, "answer"),
            fired_at: expect.any(String),
            request: byLanguage.request,
            requester: "example-requester",
            file: { uuid },
            attachment: { kind: "caption", key: "es", label: "Caption es", language: "es", origin: "manual", content_state: "known", sha256: expect.stringMatching(/^[0-9a-f]{64}$/), media_type: "text/vtt", size_bytes: Buffer.byteLength(written) },
            content: written,
        });
        expect(await answerTo("attachment_read", byKey)).toMatchObject({ attachment: { kind: "caption", key: "en-auto", language: "en", origin: "generated" }, content: expect.stringContaining("Welcome.") });

        const job = await prisma.processQueue.findFirstOrThrow({ where: { type: ProcessType.READ_ATTACHMENT } });

        expect(await app.get(ReadAttachmentRunner).run(job)).toMatchObject({ result: "succeeded", reason: "already answered" });
        expect(await answers("attachment_read")).toHaveLength(2);
        expect(await answers("attachment_read_refused")).toHaveLength(0);

        await app.get(AuditService).flush();
        await until(async () => (await prisma.auditLog.count({ where: { action: "read_attachment", targetUuid: uuid } })) >= 2);

        const audited = await prisma.auditLog.findMany({ where: { action: "read_attachment", targetUuid: uuid } });

        expect(audited).toHaveLength(2);
        expect(audited).toEqual(expect.arrayContaining([
            expect.objectContaining({ subject: "order:example-requester", target: "caption/es", result: "ok" }),
            expect.objectContaining({ subject: "order:example-requester", target: "caption/en-auto", result: "ok" }),
        ]));
    });

    it("finds an attachment by its language: the same tag first, whatever its case, then the same primary subtag, the first by key", async () => {
        const uuid = await file("lesson.mp4", "video/mp4", "the lesson");

        await caption(uuid, "a-es-mx", "es-MX", "manual", "WEBVTT\n\nMexico\n");
        await caption(uuid, "b-es-es", "es-ES", "manual", "WEBVTT\n\nSpain\n");
        await caption(uuid, "c-pt-br", "pt-BR", "manual", "WEBVTT\n\nBrazil\n");
        await caption(uuid, "z-en", "en", "manual", "WEBVTT\n\nEnglish, second by key\n");
        await caption(uuid, "y-en", "en", "manual", "WEBVTT\n\nEnglish, first by key\n");
        await caption(uuid, "x-en-gb", "en-GB", "manual", "WEBVTT\n\nBritish\n");
        await caption(uuid, "untagged", null, "manual", "WEBVTT\n\nNo language\n");
        await request("PUT", `/v1/files/${uuid}/attachments/thumbnail/es`, { media_type: "text/plain", language: "es", content: "not a caption" });

        const ask = (language: string) => ({ ...envelope(uuid), attachment: { kind: "caption", language } });
        const orders = { regional: ask("ES-es"), primary: ask("es"), other: ask("pt-PT"), exact: ask("en"), fallback: ask("en-US"), none: ask("fr") };

        for (const order of Object.values(orders)) send("read_attachment", order);

        await done(6);
        await drainQueue(app, [ProcessType.READ_ATTACHMENT]);

        expect(await keyRead(orders.regional)).toBe("b-es-es");
        expect(await keyRead(orders.primary)).toBe("a-es-mx");
        expect(await keyRead(orders.other)).toBe("c-pt-br");
        expect(await keyRead(orders.exact)).toBe("y-en");
        expect(await keyRead(orders.fallback)).toBe("x-en-gb");
        expect(await answerTo("attachment_read_refused", orders.none)).toMatchObject({
            request: orders.none.request,
            requester: "example-requester",
            file: { uuid },
            attachment: { kind: "caption", language: "fr" },
            failure: { reason_code: "attachment_not_found", retryable: false },
        });
        expect(await answers("attachment_read")).toHaveLength(5);
    });

    it("keeps to the origin the order names, by language and by key, and gives back what the order named when nothing matches", async () => {
        const uuid = await file("lesson.mp4", "video/mp4", "the lesson");

        await caption(uuid, "es-auto", "es", "generated", "WEBVTT\n\nproduced by a model\n");
        await caption(uuid, "es-person", "es", "manual", "WEBVTT\n\nwritten by a person\n");
        await caption(uuid, "en-auto", "en", "generated", "WEBVTT\n\nproduced by a model\n");

        const ask = (attachment: Record<string, unknown>) => ({ ...envelope(uuid), attachment: { kind: "caption", ...attachment } });
        const orders = {
            any: ask({ language: "es" }),
            manual: ask({ language: "es", origin: "manual" }),
            generated: ask({ language: "es", origin: "generated" }),
            noManual: ask({ language: "en", origin: "manual" }),
            keyOfAnotherOrigin: ask({ key: "es-auto", origin: "manual" }),
            keyOfItsOrigin: ask({ key: "es-auto", origin: "generated" }),
            noKey: ask({ key: "es" }),
            noKind: { ...envelope(uuid), attachment: { kind: "transcript", language: "es" } },
        };

        for (const order of Object.values(orders)) send("read_attachment", order);

        await done(8);
        await drainQueue(app, [ProcessType.READ_ATTACHMENT]);

        const refusal = async (order: { request: { uuid: string } }) => await answerTo("attachment_read_refused", order);

        expect(await keyRead(orders.any)).toBe("es-auto");
        expect(await keyRead(orders.manual)).toBe("es-person");
        expect(await keyRead(orders.generated)).toBe("es-auto");
        expect(await keyRead(orders.keyOfItsOrigin)).toBe("es-auto");
        expect((await answerTo("attachment_read", orders.manual)).content).toBe("WEBVTT\n\nwritten by a person\n");
        expect(await refusal(orders.noManual)).toMatchObject({ failure: { reason_code: "attachment_not_found", retryable: false } });
        expect((await refusal(orders.noManual)).attachment).toEqual({ kind: "caption", language: "en", origin: "manual" });
        expect((await refusal(orders.keyOfAnotherOrigin)).attachment).toEqual({ kind: "caption", key: "es-auto", origin: "manual" });
        expect((await refusal(orders.noKey)).attachment).toEqual({ kind: "caption", key: "es" });
        expect((await refusal(orders.noKind)).failure).toMatchObject({ reason_code: "attachment_not_found", retryable: false });
        expect(await answers("attachment_read")).toHaveLength(4);
        expect(await answers("attachment_read_refused")).toHaveLength(4);
    });

    it("refuses an attachment larger than 1 MiB, one whose answer would not fit in a message, one that is not text, and a file that is not there", async () => {
        const uuid = await file("lesson.mp4", "video/mp4", "the lesson");
        const missing = randomUUID();
        const line = "a line of a caption that is far too long\n";

        await caption(uuid, "huge", "es", "manual", `WEBVTT\n\n${line.repeat(Math.ceil((1024 * 1024) / line.length))}`);
        await caption(uuid, "brim", "en", "manual", "a".repeat(1024 * 1024));
        await caption(uuid, "fits", "fr", "manual", "a".repeat(1024 * 1024 - 2048));
        await request("PUT", `/v1/files/${uuid}/attachments/thumbnail/cover`, { media_type: "image/png", content: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff]).toString("base64"), encoding: "base64" });
        await request("PUT", `/v1/files/${uuid}/attachments/thumbnail/blank`, { media_type: "application/octet-stream", content: Buffer.from("text with a \u0000 in it").toString("base64"), encoding: "base64" });

        const huge = { ...envelope(uuid), attachment: { kind: "caption", key: "huge" } };
        const brim = { ...envelope(uuid), attachment: { kind: "caption", language: "en" } };
        const fits = { ...envelope(uuid), attachment: { kind: "caption", key: "fits" } };
        const gone = { ...envelope(missing), attachment: { kind: "caption", language: "es", origin: "manual" } };
        const image = { ...envelope(uuid), attachment: { kind: "thumbnail", key: "cover" } };
        const blank = { ...envelope(uuid), attachment: { kind: "thumbnail", key: "blank" } };

        for (const order of [huge, brim, fits, gone, image, blank]) send("read_attachment", order);

        await done(6);
        await drainQueue(app, [ProcessType.READ_ATTACHMENT]);

        expect(await answerTo("attachment_read_refused", huge)).toMatchObject({ file: { uuid }, attachment: { kind: "caption", key: "huge" }, failure: { reason_code: "attachment_too_large", retryable: false } });
        expect(await answerTo("attachment_read_refused", brim)).toMatchObject({ file: { uuid }, attachment: { kind: "caption", language: "en" }, failure: { reason_code: "attachment_too_large", retryable: false } });
        expect(((await answerTo("attachment_read", fits)).content as string).length).toBe(1024 * 1024 - 2048);
        expect(await answerTo("attachment_read_refused", image)).toMatchObject({ attachment: { kind: "thumbnail", key: "cover" }, failure: { reason_code: "attachment_not_text", retryable: false } });
        expect(await answerTo("attachment_read_refused", blank)).toMatchObject({ failure: { reason_code: "attachment_not_text", retryable: false } });
        expect(await answerTo("attachment_read_refused", gone)).toEqual({
            uuid: OrderAnswers.uuidOf(gone.uuid, "answer"),
            fired_at: expect.any(String),
            request: gone.request,
            requester: "example-requester",
            file: { uuid: missing },
            attachment: { kind: "caption", language: "es", origin: "manual" },
            failure: { reason_code: "file_not_found", message: expect.any(String), retryable: false },
        });
        expect(await answers("attachment_read")).toHaveLength(1);
    });

    it("tries again when the provider cannot give the content, and answers once it can", async () => {
        const uuid = await file("lesson.mp4", "video/mp4", "the lesson");
        const prisma = app.get(PrismaService);

        await caption(uuid, "es", "es", "manual", "WEBVTT\n\nwritten by a person\n");

        const order = { ...envelope(uuid), attachment: { kind: "caption", language: "es" } };
        const reading = vi.spyOn(ObjectStoreProvider.prototype, "readAttachment").mockRejectedValueOnce(new ProviderError("local", "read_attachment", true));

        try {
            send("read_attachment", order, true);
            await done(1);

            expect(await drainQueue(app, [ProcessType.READ_ATTACHMENT])).toEqual([expect.objectContaining({ result: "retry", reason: "the provider could not give the attachment", error: expect.any(ProviderError) })]);
            expect(await answers("attachment_read")).toHaveLength(0);
            expect(await answers("attachment_read_refused")).toHaveLength(0);

            const job = await prisma.processQueue.findFirstOrThrow({ where: { type: ProcessType.READ_ATTACHMENT } });

            expect(job.details).toMatchObject({ signer: "example-signer", requester: "example-requester", attachment: { kind: "caption", language: "es" } });
            expect(await app.get(ReadAttachmentRunner).run(job)).toMatchObject({ result: "succeeded", reason: "read caption/es" });
            expect(await answerTo("attachment_read", order)).toMatchObject({ content: "WEBVTT\n\nwritten by a person\n" });
        } finally {
            reading.mockRestore();
        }
    });

    it("refuses a read_attachment that names no attachment, or names it both by its key and by its language, with invalid_order", async () => {
        const uuid = await file("lesson.mp4", "video/mp4", "the lesson");

        await caption(uuid, "es", "es", "manual", "WEBVTT\n\nwritten by a person\n");

        const valid = { ...envelope(uuid), attachment: { kind: "caption", key: "es", language: null, origin: null } };

        send("read_attachment", { ...envelope(uuid), attachment: { kind: "caption" } });
        send("read_attachment", { ...envelope(uuid), attachment: { kind: "caption", key: "es", language: "es" } });
        send("read_attachment", { ...envelope(uuid), attachment: { kind: "caption", language: "not a language" } });
        send("read_attachment", { ...envelope(uuid), attachment: { kind: "caption", language: "es", origin: "imported" } });
        send("read_attachment", { ...envelope(uuid), attachment: { key: "es" } });
        send("read_attachment", valid);
        await done(6);

        expect(await app.get(PrismaService).processQueue.count({ where: { type: ProcessType.READ_ATTACHMENT } })).toBe(1);

        await drainQueue(app, [ProcessType.READ_ATTACHMENT]);

        expect(await answers("attachment_read")).toEqual([expect.objectContaining({ request: valid.request })]);
        expect((await answers("attachment_read_refused")).map((one) => (one.failure as { reason_code: string }).reason_code)).toEqual(["invalid_order", "invalid_order", "invalid_order", "invalid_order", "invalid_order"]);
        expect((await answers("attachment_read_refused")).find((one) => !(one.attachment as { kind: string }).kind)).toMatchObject({ attachment: { kind: "", key: "es" }, file: { uuid } });
        expect((await channel.checkQueue(`${queue}-dead-letter-queue`)).messageCount).toBe(0);
    });
    it("revokes with revoke_read_grant only the grants an order of the same requester, signed alike, was issued, once, and keeps when each was first revoked", async () => {
        const uuid = await file("lesson.mp4", "video/mp4", "the lesson");
        const prisma = app.get(PrismaService);
        const issue = (requester: string) => ({ ...envelope(uuid, requester), rendition: "original" });
        const ours = issue("example-requester");
        const signed = issue("example-requester");
        const theirs = issue("reports");

        send("issue_read_grant", ours);
        send("issue_read_grant", signed, true);
        send("issue_read_grant", theirs);
        await done(3);
        await drainQueue(app, [ProcessType.ISSUE_READ_GRANT]);

        const grantOf = async (order: { request: { uuid: string } }): Promise<string> => ((await answerTo("read_grant_issued", order)).grant as { uuid: string }).uuid;
        const [mine, mineSigned, others] = [await grantOf(ours), await grantOf(signed), await grantOf(theirs)];
        const api = ((await request("POST", `/v1/files/${uuid}/grants`, { rendition: "original" })) as { uuid: string }).uuid;
        const missing = randomUUID();
        const revoke = (grants: string[], requester = "example-requester") => ({ uuid: randomUUID(), fired_at: new Date().toISOString(), request: { uuid: randomUUID(), reference: "example-requester-100001" }, requester, grants: grants.map((one) => ({ uuid: one })) });
        const first = revoke([mine, mineSigned, others, api, missing]);
        const again = { ...revoke([]), grant: { uuid: mine } };

        delete (again as { grants?: unknown }).grants;

        send("revoke_read_grant", first);
        send("revoke_read_grant", first);
        await done(4);
        await new Promise((resolve) => setTimeout(resolve, 300));

        expect(await prisma.processQueue.count({ where: { type: ProcessType.REVOKE_READ_GRANT } })).toBe(1);
        expect(await drainQueue(app, [ProcessType.REVOKE_READ_GRANT])).toEqual([expect.objectContaining({ result: "succeeded", reason: "revoked 1, not found 4" })]);

        const revoked = await answerTo("read_grant_revoked", first);
        const instant = (revoked.grants as { revoked_at: string }[])[0]!.revoked_at;

        expect(revoked).toEqual({
            uuid: OrderAnswers.uuidOf(first.uuid, "answer"),
            fired_at: expect.any(String),
            request: first.request,
            requester: "example-requester",
            grants: [{ uuid: mine, revoked_at: instant }],
            not_found: [mineSigned, others, api, missing],
        });

        const statusOf = async (grant: string) => ((await app.inject({ method: "GET", url: `/v1/grants/${grant}`, headers: admin.header })).json() as { status: string }).status;

        expect(await statusOf(mine)).toBe("revoked");
        expect(await Promise.all([mineSigned, others, api].map(statusOf))).toEqual(["active", "active", "active"]);

        const job = await prisma.processQueue.findFirstOrThrow({ where: { type: ProcessType.REVOKE_READ_GRANT } });

        expect(await app.get(RevokeReadGrantRunner).run(job)).toMatchObject({ result: "succeeded", reason: "already answered" });

        send("revoke_read_grant", again);
        send("revoke_read_grant", { ...revoke([mineSigned]) }, true);
        await done(6);
        await drainQueue(app, [ProcessType.REVOKE_READ_GRANT]);

        expect(await answerTo("read_grant_revoked", again)).toMatchObject({ grants: [{ uuid: mine, revoked_at: instant }], not_found: [] });
        expect(await statusOf(mineSigned)).toBe("revoked");
        expect(await answers("read_grant_revoked")).toHaveLength(3);

        const marked = await prisma.resilientMqOutboxEvent.findMany({ where: { propertiesJson: { path: ["headers", "x-file-manager-answer"], equals: "true" } }, select: { type: true } });

        expect(marked.length).toBeGreaterThan(0);
        expect(marked.filter((row) => row.type?.endsWith(".read_grant_revoked"))).toEqual([]);
    });

    it("refuses a revoke_read_grant that names nothing it may revoke with grant_not_found, and one that does not follow its schema with invalid_order", async () => {
        const uuid = await file("lesson.mp4", "video/mp4", "the lesson");
        const order = { ...envelope(uuid, "reports"), rendition: "original" };

        send("issue_read_grant", order);
        await done(1);
        await drainQueue(app, [ProcessType.ISSUE_READ_GRANT]);

        const grant = ((await answerTo("read_grant_issued", order)).grant as { uuid: string }).uuid;
        const origin = () => ({ uuid: randomUUID(), fired_at: new Date().toISOString(), request: { uuid: randomUUID(), reference: null }, requester: "example-requester" });
        const foreign = { ...origin(), grant: { uuid: grant } };
        const both = { ...origin(), grant: { uuid: grant }, grants: [{ uuid: grant }] };
        const none = { ...origin(), grants: [] };

        send("revoke_read_grant", foreign);
        send("revoke_read_grant", both);
        send("revoke_read_grant", none);
        send("revoke_read_grant", { uuid: randomUUID(), fired_at: new Date().toISOString(), grant: { uuid: grant } });
        await done(5);
        await drainQueue(app, [ProcessType.REVOKE_READ_GRANT]);

        expect(await answerTo("read_grant_revocation_refused", foreign)).toMatchObject({ requester: "example-requester", grants: [{ uuid: grant }], failure: { reason_code: "grant_not_found", retryable: false } });
        expect(await answerTo("read_grant_revocation_refused", both)).toMatchObject({ grants: [{ uuid: grant }], failure: { reason_code: "invalid_order", retryable: false } });
        expect(await answerTo("read_grant_revocation_refused", none)).toMatchObject({ grants: [], failure: { reason_code: "invalid_order" } });
        expect(await answers("read_grant_revocation_refused")).toHaveLength(3);
        expect(await app.get(PrismaService).accessGrant.count({ where: { revokedAt: { not: null } } })).toBe(0);
    });
});
