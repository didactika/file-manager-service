import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { ConfigService } from "@nestjs/config";
import { ProcessType } from "@prisma/client";
import { connect, type Channel, type ChannelModel } from "amqplib";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaService } from "../../src/database/prisma.service";
import { EventStores } from "../../src/modules/events/event-stores";
import { MessageGuard } from "../../src/modules/events/security/message-guard";
import { MessageKeys } from "../../src/modules/events/security/message-keys";
import { MessageSigner } from "../../src/modules/events/security/message-signer";
import { OrderAnswers } from "../../src/modules/orders/order-answers";
import { OrderSubscriberService } from "../../src/modules/orders/order-subscriber.service";
import { ProcessQueueService } from "../../src/modules/queue/process-queue.service";
import { encryptionKeyFiles, signingKeyFiles } from "../support/message-keys";
import { drainQueue } from "../support/queue-drain";
import { createTestApplication, outboxEvents, resetDatabase, writeKeys } from "../support/test-application";
import type { TestKey } from "../support/types/test-application.types";

const BROKER = process.env.TEST_RABBITMQ_URL ?? "amqp://guest:guest@127.0.0.1:55672";
const EXCHANGE = "events-order-edges-test";
const NAMESPACE = "file-manager";

describe("the orders at their edges", () => {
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
        const found = (await answers(name)).find((one) => (one.request as { uuid: string } | undefined)?.uuid === order.request.uuid);

        if (!found) throw new Error(`The order of the request ${order.request.uuid} has no ${name}`);

        return found;
    };

    beforeAll(async () => {
        process.env.EVENT_RECIPIENT_KEYS_FILE = sealing.recipients;
        admin = (await writeKeys([{ id: "admin" }])).admin!;
        app = await createTestApplication();
        queue = `file-manager.order-edges.test-${randomUUID().slice(0, 8)}`;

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

    const inbox = async () => await app.get(PrismaService).resilientMqInboxEvent.groupBy({ by: ["status"], _count: true });

    it("answers once an order whose text the database cannot keep, instead of taking it back for ever", async () => {
        const uuid = await file("lesson.mp4", "video/mp4", "the lesson");
        const nul = { ...envelope(uuid), request: { uuid: randomUUID(), reference: "example-requester\u00000042" }, rendition: "original" };
        const broken = { ...envelope(uuid), rendition: "original\ud800" };
        const content = { ...envelope(uuid), attachment: { kind: "caption", key: "es", media_type: "text/vtt", content: "WEBVTT\u0000\n" }, replace: "always" };
        const label = { ...envelope(uuid), attachment: { kind: "caption", key: "fr", media_type: "text/vtt", label: "Fran\udc00ais", content: "WEBVTT\n" }, replace: "always" };
        const valid = { ...envelope(uuid), rendition: "original" };

        send("issue_read_grant", nul);
        send("issue_read_grant", broken);
        send("store_attachment", content);
        send("store_attachment", label);
        send("issue_read_grant", valid);
        await done(5);
        await drainQueue(app, [ProcessType.ISSUE_READ_GRANT, ProcessType.STORE_ATTACHMENT]);

        const refused = await answerTo("read_grant_refused", nul);

        expect(refused).toMatchObject({ failure: { reason_code: "invalid_order", retryable: false }, request: { uuid: nul.request.uuid, reference: "example-requester\ufffd0042" } });
        expect(await answerTo("read_grant_refused", broken)).toMatchObject({ failure: { reason_code: "invalid_order" } });
        expect(await answerTo("attachment_refused", content)).toMatchObject({ failure: { reason_code: "invalid_attachment" } });
        expect(await answerTo("attachment_refused", label)).toMatchObject({ failure: { reason_code: "invalid_attachment" } });
        expect(await answerTo("read_grant_issued", valid)).toMatchObject({ file: { uuid } });
        expect(await answers("read_grant_refused")).toHaveLength(2);
        expect(await inbox()).toEqual([{ status: "DONE", _count: 5 }]);
        expect((await app.get(PrismaService).resilientMqInboxEvent.findMany()).map((row) => row.attempt)).toEqual([1, 1, 1, 1, 1]);
        expect((await app.get(PrismaService).resilientMqInboxEvent.findFirstOrThrow({ where: { messageId: nul.uuid } })).payloadJson).toMatchObject({ request: { reference: "example-requester\ufffd0042" } });
        await new Promise((resolve) => setTimeout(resolve, 1_500));
        expect((await channel.checkQueue(queue)).messageCount).toBe(0);
        expect(await inbox()).toEqual([{ status: "DONE", _count: 5 }]);
        expect((await channel.checkQueue(`${queue}-dead-letter-queue`)).messageCount).toBe(0);
        expect(await app.get(PrismaService).attachment.count()).toBe(0);
    });

    it("refuses an attachment whose base64 is not base64, instead of storing what it decodes into", async () => {
        const uuid = await file("lesson.mp4", "video/mp4", "the lesson");
        const order = { ...envelope(uuid), attachment: { kind: "thumbnail", key: "default", media_type: "image/png", encoding: "base64", content: "!!!" }, replace: "always" };

        send("store_attachment", order);
        await done(1);

        expect(await answerTo("attachment_refused", order)).toMatchObject({ attachment: { kind: "thumbnail", key: "default" }, failure: { reason_code: "invalid_attachment" } });
        expect(await app.get(PrismaService).processQueue.count({ where: { type: ProcessType.STORE_ATTACHMENT } })).toBe(0);
    });

    it("runs and answers once an order delivered twice under two message ids, and takes fields it does not know", async () => {
        const uuid = await file("lesson.mp4", "video/mp4", "the lesson");
        const order = { ...envelope(uuid), request: { uuid: randomUUID(), reference: "example-requester-0042", trace: "x" }, file: { uuid, version: 2 }, rendition: "original", hint: { deep: true } };
        const publish = (messageId: string) => channel.publish(EXCHANGE, `${NAMESPACE}.issue_read_grant`, Buffer.from(JSON.stringify(order)), { type: `${NAMESPACE}.issue_read_grant`, messageId, contentType: "application/json", persistent: true });

        publish(randomUUID());
        publish(randomUUID());
        await done(2);
        await drainQueue(app, [ProcessType.ISSUE_READ_GRANT]);

        expect(await app.get(PrismaService).processQueue.count({ where: { type: ProcessType.ISSUE_READ_GRANT } })).toBe(1);
        expect(await answers("read_grant_issued")).toHaveLength(1);
        expect(await answerTo("read_grant_issued", order)).toMatchObject({ request: { uuid: order.request.uuid, reference: "example-requester-0042" } });
    });

    it("keeps the attachment of the newest store_attachment by fired_at, whatever order they arrive in", async () => {
        const uuid = await file("lesson.mp4", "video/mp4", "the lesson");
        const store = (firedAt: string, text: string, replace = "always") => ({ ...envelope(uuid), fired_at: firedAt, attachment: { kind: "caption", key: "es", media_type: "text/vtt", language: "es", origin: "generated", content: `WEBVTT\n\n${text}\n` }, replace });
        const older = store("2026-12-11T09:00:00.000Z", "older");
        const newer = store("2026-12-11T09:05:00.000Z", "newer");
        const content = async () => (await app.inject({ method: "GET", url: `/v1/files/${uuid}/attachments/caption/es`, headers: { ...admin.header, accept: "text/vtt" } })).body;

        send("store_attachment", newer);
        await done(1);
        await drainQueue(app, [ProcessType.STORE_ATTACHMENT]);
        send("store_attachment", older);
        await done(2);
        await drainQueue(app, [ProcessType.STORE_ATTACHMENT]);

        expect(await content()).toBe("WEBVTT\n\nnewer\n");
        expect(await answerTo("attachment_stored", newer)).toMatchObject({ attachment: { kind: "caption", key: "es" } });
        expect(await answerTo("attachment_refused", older)).toMatchObject({ failure: { reason_code: "superseded", retryable: false } });

        const latest = store("2026-12-11T09:10:00.000Z", "latest", "generated_only");

        send("store_attachment", latest);
        await done(3);
        await drainQueue(app, [ProcessType.STORE_ATTACHMENT]);

        expect(await content()).toBe("WEBVTT\n\nlatest\n");
        expect(await answers("attachment_stored")).toHaveLength(2);
    });

    it("lets an order asked for after a write through the API replace it, and not one asked for before", async () => {
        const uuid = await file("lesson.mp4", "video/mp4", "the lesson");
        const before = { ...envelope(uuid), fired_at: new Date(Date.now() - 60_000).toISOString(), attachment: { kind: "caption", key: "en", media_type: "text/vtt", origin: "generated", content: "WEBVTT\n\nbefore\n" }, replace: "always" };

        await caption(uuid, "en", "en", "generated", "WEBVTT\n\nthrough the API\n");
        send("store_attachment", before);
        await done(1);
        await drainQueue(app, [ProcessType.STORE_ATTACHMENT]);

        expect(await answerTo("attachment_refused", before)).toMatchObject({ failure: { reason_code: "superseded" } });

        const after = { ...before, uuid: randomUUID(), request: { uuid: randomUUID(), reference: null }, fired_at: new Date(Date.now() + 1_000).toISOString(), attachment: { ...before.attachment, content: "WEBVTT\n\nafter\n" } };

        send("store_attachment", after);
        await done(2);
        await drainQueue(app, [ProcessType.STORE_ATTACHMENT]);

        expect(await answerTo("attachment_stored", after)).toMatchObject({ attachment: { key: "en" } });
    });
});
