import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestApplication, resetDatabase, writeKeys } from "../support/test-application";
import type { TestKey } from "../support/types/test-application.types";

describe("the limit of requests", () => {
    const limit = process.env.RATE_LIMIT_PER_MINUTE;
    let app: NestFastifyApplication;
    let first: TestKey;
    let second: TestKey;

    beforeAll(async () => {
        process.env.RATE_LIMIT_PER_MINUTE = "5";

        const keys = await writeKeys([{ id: "first" }, { id: "second" }]);

        first = keys.first!;
        second = keys.second!;
        app = await createTestApplication();
        await resetDatabase(app);
    });

    afterAll(async () => {
        await app.close();
        process.env.RATE_LIMIT_PER_MINUTE = limit;
    });

    const get = async (url: string, headers: Record<string, string>, address: string) => await app.inject({ method: "GET", url, headers, remoteAddress: address });

    it("counts each identity on its own, even behind one address, and answers 429 with Retry-After past its limit", async () => {
        for (let one = 0; one < 5; one++) expect((await get("/v1/libraries", first.header, "192.0.2.10")).statusCode).toBe(200);

        const refused = await get("/v1/libraries", first.header, "192.0.2.10");

        expect(refused.statusCode).toBe(429);
        expect(Number(refused.headers["retry-after"])).toBeGreaterThan(0);
        expect(refused.json()).toMatchObject({ code: "rate_limited" });
        expect((await get("/v1/libraries", second.header, "192.0.2.10")).statusCode).toBe(200);
    });

    it("refuses an address that keeps failing to authenticate, before checking its credential", async () => {
        for (let one = 0; one < 5; one++) expect((await get("/v1/libraries", { authorization: "Bearer fmk_nobody.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" }, "192.0.2.20")).statusCode).toBe(401);

        expect((await get("/v1/libraries", { authorization: "Bearer fmk_nobody.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" }, "192.0.2.20")).statusCode).toBe(429);
        expect((await get("/v1/libraries", second.header, "192.0.2.20")).statusCode).toBe(429);
        expect((await get("/v1/libraries", second.header, "192.0.2.21")).statusCode).toBe(200);
    });

    it("counts the routes without credential by address, and never the health checks", async () => {
        for (let one = 0; one < 5; one++) expect((await get("/v1/content/l2ObDTyviJdVwMfE7qxNF0KI1PiZWx91X7ZySamEJu8", {}, "192.0.2.30")).statusCode).toBe(404);

        expect((await get("/v1/content/l2ObDTyviJdVwMfE7qxNF0KI1PiZWx91X7ZySamEJu8", {}, "192.0.2.30")).statusCode).toBe(429);

        for (let one = 0; one < 10; one++) expect((await get("/health/live", {}, "192.0.2.30")).statusCode).toBe(200);
    });
});
