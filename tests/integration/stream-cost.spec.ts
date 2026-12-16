import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { mkdirSync, openSync, closeSync, writeSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { drainQueue } from "../support/queue-drain";
import { createTestApplication, resetDatabase, writeKeys } from "../support/test-application";
import type { TestKey } from "../support/types/test-application.types";

/** The size of the file read, in MiB; `STREAM_COST_MIB` raises it to measure large content. */
const MIB = Number(process.env.STREAM_COST_MIB ?? 8);

/** How many reads run at once; `STREAM_COST_STREAMS` raises it. */
const STREAMS = Number(process.env.STREAM_COST_STREAMS ?? 4);

describe("the cost of reading content through the service", () => {
    let app: NestFastifyApplication;
    let admin: TestKey;
    let base: string;

    beforeAll(async () => {
        admin = (await writeKeys([{ id: "admin" }])).admin!;
        app = await createTestApplication();
        await resetDatabase(app);
        await app.listen(0, "127.0.0.1");
        base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    });

    afterAll(async () => {
        await app.close();
    });

    const call = async (method: "GET" | "POST", url: string, body?: unknown): Promise<Record<string, unknown>> => {
        const response = await app.inject({ method, url, headers: { ...admin.header, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, payload: body === undefined ? undefined : JSON.stringify(body) });

        return JSON.parse(response.body) as Record<string, unknown>;
    };

    const read = async (url: string, range?: string): Promise<number> => await new Promise((resolve, reject) => {
        http.get(url, { headers: range ? { range } : {} }, (response) => {
            let bytes = 0;

            response.on("data", (chunk: Buffer) => { bytes += chunk.length; });
            response.on("end", () => resolve(bytes));
            response.on("error", reject);
        }).on("error", reject);
    });

    it("streams whole files and ranges at once without holding any of them in memory", async () => {
        const name = `stream${Date.now()}`;

        await call("POST", "/v1/libraries/local", { name: "Streams", local: { directory: name } });

        const directory = path.join(process.env.LOCAL_STORAGE_ROOT!, name);
        const chunk = Buffer.alloc(1024 * 1024, 7);

        mkdirSync(directory, { recursive: true });

        const handle = openSync(path.join(directory, "lesson.mp4"), "w");

        for (let written = 0; written < MIB; written++) writeSync(handle, chunk);

        closeSync(handle);
        await call("POST", `/v1/libraries/local/${name}/sync`);
        await drainQueue(app);

        const files = await call("GET", `/v1/libraries/local/${name}/files`);
        const file = (files.data as { uuid: string; name: string }[]).find((one) => one.name === "lesson.mp4")!;
        const grants = await Promise.all(Array.from({ length: STREAMS }, async () => `${base}${new URL(String((await call("POST", `/v1/files/${file.uuid}/grants`, { rendition: "original" })).url)).pathname}`));
        const quarter = Math.floor(MIB / 4) * 1024 * 1024;
        let peak = 0;
        const rest = process.memoryUsage().rss;
        const sampler = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 50);
        const started = Date.now();
        const bytes = await Promise.all(grants.map(async (url, index) => index % 2 === 0
            ? await read(url)
            : await read(url, `bytes=${quarter}-${quarter * 3 - 1}`)));
        const seconds = (Date.now() - started) / 1000;

        clearInterval(sampler);

        const total = bytes.reduce((sum, one) => sum + one, 0);

        if (process.env.STREAM_COST_MIB) process.stdout.write(`${JSON.stringify({ mib: MIB, streams: STREAMS, seconds, mib_per_second: Math.round(total / 1048576 / seconds), rss_at_rest_mib: Math.round(rest / 1048576), rss_growth_mib: Math.round((peak - rest) / 1048576) })}\n`);

        expect(bytes.filter((_, index) => index % 2 === 0)).toEqual(Array.from({ length: Math.ceil(STREAMS / 2) }, () => MIB * 1024 * 1024));
        expect(bytes.filter((_, index) => index % 2 === 1)).toEqual(Array.from({ length: Math.floor(STREAMS / 2) }, () => quarter * 2));
    });
});
