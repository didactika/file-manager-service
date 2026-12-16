import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { ProcessStatus, ProcessType } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { PrismaService } from "../../src/database/prisma.service";
import { FileStateService } from "../../src/modules/files/file-state.service";
import { ProcessQueueService } from "../../src/modules/queue/process-queue.service";
import { OrderAnswers } from "../../src/modules/orders/order-answers";
import { UndeliverableAnswers } from "../../src/modules/worker/undeliverable-answers";
import { IssueReadGrantOrderSchema, ReadAttachmentOrderSchema, RevokeReadGrantOrderSchema, StoreAttachmentOrderSchema } from "../../src/modules/orders/order.schemas";
import { FileManagerWorker } from "../../src/modules/worker/file-manager.worker";
import { drainQueue } from "../support/queue-drain";
import { createTestApplication, outboxEvents, resetDatabase, writeKeys } from "../support/test-application";
import type { TestKey } from "../support/types/test-application.types";
import type { Json } from "../support/types/common.types";

describe("the AsyncAPI contract", () => {
    const document = parse(readFileSync(path.join(process.cwd(), "docs", "api", "asyncapi.yaml"), "utf8")) as Json;
    const components = document.components as Json;
    const messages = components.messages as Record<string, { name: string; payload: Json; examples?: { payload: Json }[] }>;
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    let app: NestFastifyApplication;
    let admin: TestKey;

    addFormats(ajv);
    ajv.addSchema({ $id: "contract", components });

    const rewrite = (node: unknown): unknown => {
        if (Array.isArray(node)) return node.map(rewrite);
        if (node === null || typeof node !== "object") return node;

        return Object.fromEntries(Object.entries(node as Json).map(([key, value]) => [key, key === "$ref" && typeof value === "string" ? `contract${value}` : rewrite(value)]));
    };
    const validatorOf = (name: string) => {
        const message = Object.values(messages).find((one) => one.name === name);

        if (!message) throw new Error(`${name} is not in the contract`);

        return ajv.compile(rewrite(message.payload) as Json);
    };

    beforeAll(async () => {
        admin = (await writeKeys([{ id: "admin" }])).admin!;
        app = await createTestApplication();
        await resetDatabase(app);
    });

    afterAll(async () => {
        await app.close();
    });

    it("validates its own examples", () => {
        for (const message of Object.values(messages)) {
            const validate = validatorOf(message.name);

            for (const example of message.examples ?? []) expect(validate(example.payload), `${message.name}: ${JSON.stringify(validate.errors)}`).toBe(true);
        }
    });

    it("describes the orders as the subscriber reads them", () => {
        const schemas = { issue_read_grant: IssueReadGrantOrderSchema, store_attachment: StoreAttachmentOrderSchema, read_attachment: ReadAttachmentOrderSchema, revoke_read_grant: RevokeReadGrantOrderSchema };

        for (const [name, schema] of Object.entries(schemas)) {
            const message = Object.values(messages).find((one) => one.name === name);

            expect(message?.examples?.length, name).toBeGreaterThan(0);

            for (const example of message!.examples!) expect(schema.safeParse(example.payload).success, `${name}: ${JSON.stringify(example.payload)}`).toBe(true);
        }
    });

    it("describes every event the service publishes, as it publishes it", async () => {
        const call = async (method: "POST" | "PUT" | "PATCH" | "DELETE", url: string, body?: unknown, headers: Record<string, string> = {}) => {
            const raw = Buffer.isBuffer(body);
            const response = await app.inject({ method, url, headers: { ...admin.header, ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}), ...headers }, payload: body === undefined ? undefined : raw ? (body as Buffer) : JSON.stringify(body) });

            return response.body ? JSON.parse(response.body) as Json : {};
        };

        await call("POST", "/v1/libraries/local", { name: "Events", local: { directory: "events" } });
        await call("PATCH", "/v1/libraries/local/events", { name: "Events renamed" });

        const created = await call("POST", "/v1/libraries/local/events/files", { name: "a.mp4", media_type: "video/mp4", metadata: { unit: "01" } });
        const uuid = (created.file as { uuid: string }).uuid;

        await call("PUT", new URL((created.upload as { url: string }).url).pathname, Buffer.from("content"), { "content-type": "video/mp4" });
        await call("PATCH", `/v1/files/${uuid}`, { metadata: { unit: "02" } });
        await call("PUT", `/v1/files/${uuid}/attachments/caption/es`, { media_type: "text/vtt", language: "es", origin: "generated", content: "WEBVTT\n" });
        await call("DELETE", `/v1/files/${uuid}/attachments/caption/es`);
        const outside = path.join(process.env.LOCAL_STORAGE_ROOT!, "events", "handbooks", "handbook.pdf");

        mkdirSync(path.dirname(outside), { recursive: true });
        writeFileSync(outside, "handbook");
        await call("POST", "/v1/libraries/local/events/sync");
        await drainQueue(app, [ProcessType.LIBRARY_SYNC, ProcessType.LIBRARY_SYNC_PAGE]);

        const queue = app.get(ProcessQueueService);
        const order = (fileUuid: string) => ({ orderUuid: randomUUID(), request: { uuid: randomUUID(), reference: "example-requester-100001" }, requester: "example-requester", signer: null, fileUuid });
        const caption = { kind: "caption", key: "caption-es", label: "Español (automatic)", language: "es", origin: "generated" as const, media_type: "text/vtt", content: "WEBVTT\n", encoding: "utf-8" as const };

        const issued = order(uuid);

        await queue.enqueue(ProcessType.ISSUE_READ_GRANT, { ...issued, rendition: "audio", expiresInSeconds: 3600, maxUses: 20 });
        await queue.enqueue(ProcessType.ISSUE_READ_GRANT, { ...order(randomUUID()), rendition: "original", expiresInSeconds: null, maxUses: null });
        await queue.enqueue(ProcessType.STORE_ATTACHMENT, { ...order(uuid), attachment: caption, replace: "never" });
        await drainQueue(app, [ProcessType.ISSUE_READ_GRANT, ProcessType.STORE_ATTACHMENT]);

        const sender = () => {
            const { fileUuid: _file, ...rest } = order(uuid);

            return rest;
        };

        await queue.enqueue(ProcessType.REVOKE_READ_GRANT, { ...sender(), grantUuids: [OrderAnswers.uuidOf(issued.orderUuid, "grant"), randomUUID()] });
        await queue.enqueue(ProcessType.REVOKE_READ_GRANT, { ...sender(), grantUuids: [randomUUID()] });
        await drainQueue(app, [ProcessType.REVOKE_READ_GRANT]);
        await queue.enqueue(ProcessType.STORE_ATTACHMENT, { ...order(uuid), attachment: caption, replace: "never" });
        await drainQueue(app, [ProcessType.STORE_ATTACHMENT]);
        await queue.enqueue(ProcessType.READ_ATTACHMENT, { ...order(uuid), attachment: { kind: "caption", language: "es", origin: "generated" } });
        await queue.enqueue(ProcessType.READ_ATTACHMENT, { ...order(uuid), attachment: { kind: "caption", key: "caption-fr" } });
        await queue.enqueue(ProcessType.READ_ATTACHMENT, { ...order(randomUUID()), attachment: { kind: "caption", language: "es", origin: "manual" } });
        await drainQueue(app, [ProcessType.READ_ATTACHMENT]);
        await call("DELETE", `/v1/files/${uuid}`);

        const prisma = app.get(PrismaService);
        const answer = await prisma.resilientMqOutboxEvent.findFirstOrThrow({ where: { type: { endsWith: ".read_grant_refused" } } });

        await prisma.resilientMqOutboxEvent.update({ where: { id: answer.id }, data: { status: "ERROR", attempt: 10, errorMessage: "returned as unroutable" } });
        await app.get(UndeliverableAnswers).raise();

        for (const ending of ["failed", "expired"] as const) {
            const pending = await call("POST", "/v1/libraries/local/events/files", { name: `${ending}.mp4`, media_type: "video/mp4" });
            const file = await prisma.file.update({ where: { uuid: (pending.file as { uuid: string }).uuid }, data: { expiresAt: new Date(Date.now() - 60_000) }, include: { library: true } });

            if (ending === "failed") await app.get(FileStateService).fail(file, "upload_rejected");
            else await app.get(FileStateService).expire(file);
        }

        const job = await prisma.processQueue.create({ data: { type: ProcessType.UPLOAD_VERIFICATION, status: ProcessStatus.PROCESSING, lockedBy: (app.get(FileManagerWorker) as unknown as { workerId: string }).workerId, details: { fileUuid: uuid, since: new Date().toISOString() } } });

        await (app.get(FileManagerWorker) as unknown as { saveResult(process: unknown, update: unknown): Promise<void> }).saveResult(job, { id: job.id, status: ProcessStatus.FAILED, attempts: 6, details: job.details });
        await call("DELETE", "/v1/libraries/local/events");

        const events = await outboxEvents(app);
        const problems = events.flatMap((event) => {
            const validate = validatorOf(event.name);

            return validate(event.payload) ? [] : [`${event.name}: ${JSON.stringify(validate.errors)}`];
        });
        const published = new Set(events.map((event) => event.name));
        const operations = Object.values(document.operations as Record<string, { action: string; messages: { $ref: string }[] }>);
        const declared = operations.filter((operation) => operation.action === "send").flatMap((operation) => operation.messages.map((ref) => messages[ref.$ref.split("/").pop()!]!.name));

        expect(problems).toEqual([]);
        expect(declared.filter((name) => !published.has(name))).toEqual([]);
    });
});
