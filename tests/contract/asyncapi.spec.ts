import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { ProcessStatus, ProcessType } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { PrismaService } from "../../src/database/prisma.service";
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

    it("describes every event the service publishes, as it publishes it", async () => {
        const call = async (method: "POST" | "PUT" | "PATCH" | "DELETE", url: string, body?: unknown, headers: Record<string, string> = {}) => {
            const raw = Buffer.isBuffer(body);
            const response = await app.inject({ method, url, headers: { ...admin.header, ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}), ...headers }, payload: body === undefined ? undefined : raw ? (body as Buffer) : JSON.stringify(body) });

            return response.body ? JSON.parse(response.body) as Json : {};
        };

        await call("POST", "/v1/libraries", { provider: "local", external_id: "events", name: "Events" });
        await call("PATCH", "/v1/libraries/local:events", { name: "Events renamed" });

        const created = await call("POST", "/v1/libraries/local:events/files", { name: "a.mp4", media_type: "video/mp4", languages: ["es"], metadata: { unit: "01" } });
        const uuid = (created.file as { uuid: string }).uuid;

        await call("PUT", new URL((created.upload as { url: string }).url).pathname, Buffer.from("content"), { "content-type": "video/mp4" });
        await call("PATCH", `/v1/files/${uuid}`, { languages: ["es", "en"] });
        await call("PUT", `/v1/files/${uuid}/attachments/caption/es`, { media_type: "text/vtt", language: "es", origin: "generated", content: "WEBVTT\n" });
        await call("DELETE", `/v1/files/${uuid}/attachments/caption/es`);
        await call("POST", "/v1/libraries/local:events/sync");
        await drainQueue(app, [ProcessType.LIBRARY_SYNC, ProcessType.LIBRARY_SYNC_PAGE]);
        await call("DELETE", `/v1/files/${uuid}`);

        const prisma = app.get(PrismaService);
        const job = await prisma.processQueue.create({ data: { type: ProcessType.UPLOAD_VERIFICATION, status: ProcessStatus.PROCESSING, details: { fileUuid: uuid, since: new Date().toISOString() } } });

        await (app.get(FileManagerWorker) as unknown as { saveResult(process: unknown, update: unknown): Promise<void> }).saveResult(job, { id: job.id, status: ProcessStatus.FAILED, attempts: 6, details: job.details });
        await call("DELETE", "/v1/libraries/local:events");

        const events = await outboxEvents(app);
        const problems = events.flatMap((event) => {
            const validate = validatorOf(event.name);

            return validate(event.payload) ? [] : [`${event.name}: ${JSON.stringify(validate.errors)}`];
        });
        const published = new Set(events.map((event) => event.name));
        const declared = Object.values(messages).map((message) => message.name);

        expect(problems).toEqual([]);
        expect(declared.filter((name) => !published.has(name))).toEqual([]);
    });
});
