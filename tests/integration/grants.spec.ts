import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { ProcessType } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaService } from "../../src/database/prisma.service";
import { ProcessQueueService } from "../../src/modules/queue/process-queue.service";
import { FAKE_BUNNY, FakeBunny } from "../support/fake-bunny";
import { drainQueue } from "../support/queue-drain";
import { createTestApplication, outboxEvents, resetDatabase, writeKeys, writeSecret } from "../support/test-application";
import type { TestKey } from "../support/types/test-application.types";

describe("the read grants", () => {
    let app: NestFastifyApplication;
    let admin: TestKey;
    const fake = new FakeBunny();

    beforeAll(async () => {
        process.env.GRANT_STREAM_CHECK_SECONDS = "1";
        await fake.start();
        admin = (await writeKeys([{ id: "admin" }])).admin!;
        app = await createTestApplication();
    });

    afterAll(async () => {
        await app.close();
        await fake.stop();
        delete process.env.GRANT_STREAM_CHECK_SECONDS;
    });

    beforeEach(async () => {
        await resetDatabase(app);
        fake.reset();
    });

    const request = async (method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: unknown, key: TestKey | null = admin) => {
        const response = await app.inject({ method, url, headers: { ...(key ? key.header : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}) }, payload: body === undefined ? undefined : JSON.stringify(body) });

        return { status: response.statusCode, headers: response.headers, raw: response.body, body: response.body && response.headers["content-type"]?.toString().includes("json") ? JSON.parse(response.body) as Record<string, unknown> : null };
    };

    /**
     * Registers the Bunny Stream library of the simulator with one encoded video, and adopts it.
     *
     * @param tokenKey - Whether the library has the credential that signs the addresses of its pull zone.
     * @param resolutions - The resolutions the video is listed in.
     * @returns The `uuid` of the file.
     */
    const videoFile = async (tokenKey: boolean, resolutions = "360p"): Promise<string> => {
        writeSecret("bunny-stream-key", FAKE_BUNNY.streamApiKey);
        writeSecret("bunny-token-key", FAKE_BUNNY.tokenKey);

        const settings = { api_url: `${fake.base}/stream-api`, tus_url: `${fake.base}/tusupload`, cdn_hostname: fake.base.replace("http://", ""), cdn_scheme: "http" };

        expect((await request("POST", "/v1/libraries/bunny-stream", { name: "Videos", bunny_stream: { library_id: FAKE_BUNNY.libraryId, ...settings } })).status).toBe(201);
        expect((await request("PUT", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/credentials`, { credentials: { api_key: "secret:bunny-stream-key", ...(tokenKey ? { token_key: "secret:bunny-token-key" } : {}) } })).status).toBe(200);

        const guid = "0f0e0d0c-0b0a-4908-8706-000000000001";

        fake.videos.set(guid, { guid, title: "Lesson 01", status: 4, length: 60, storageSize: 9, availableResolutions: resolutions, hasMP4Fallback: true, captions: new Map(), content: Buffer.from("the video") });
        await request("POST", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/sync`);
        await drainQueue(app);

        return (await app.get(PrismaService).file.findFirstOrThrow()).uuid;
    };

    const grant = async (uuid: string, body: Record<string, unknown> = {}): Promise<{ uuid: string; path: string; expires_at: string }> => {
        const created = await request("POST", `/v1/files/${uuid}/grants`, body);

        expect(created.status).toBe(201);

        return { uuid: String(created.body!.uuid), path: new URL(String(created.body!.url)).pathname, expires_at: String(created.body!.expires_at) };
    };

    it("redirects only to an address the provider signed, with an expiry no later than the grant's, and streams otherwise", async () => {
        const unsignedFile = await videoFile(false);
        const library = await request("GET", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}`);

        expect(library.body!.capabilities).not.toContain("signed_urls");

        const streamed = await request("GET", (await grant(unsignedFile)).path, undefined, null);

        expect(streamed.status).toBe(200);
        expect(streamed.raw).toBe("the video");

        writeSecret("bunny-token-key", FAKE_BUNNY.tokenKey);
        await request("PUT", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}/credentials`, { credentials: { token_key: "secret:bunny-token-key" } });
        expect((await request("GET", `/v1/libraries/bunny-stream/${FAKE_BUNNY.libraryId}`)).body!.capabilities).toContain("signed_urls");

        const short = await grant(unsignedFile, { expires_in_seconds: 120 });
        const redirected = await request("GET", short.path, undefined, null);
        const location = new URL(String(redirected.headers.location));

        expect(redirected.status).toBe(302);
        expect(location.searchParams.get("token")).toMatch(/^[A-Za-z0-9_-]{20,}$/);
        expect(Number(location.searchParams.get("expires")) * 1000).toBeLessThanOrEqual(Date.parse(short.expires_at) + 1000);
    });

    it("gives for audio the lightest rendition the pull zone serves, through the API and through the order, signed or not", async () => {
        for (const tokenKey of [false, true]) {
            await resetDatabase(app);
            fake.reset();

            const uuid = await videoFile(tokenKey, "240p,360p,720p");
            const asked = async (): Promise<unknown> => (await request("POST", `/v1/files/${uuid}/grants`, { rendition: "audio" })).body!.rendition;

            expect(await asked()).toBe("play_240p");

            fake.brokenFiles.set("play_240p.mp4", 502);
            expect(await asked()).toBe("play_360p");

            fake.brokenFiles.set("play_360p.mp4", 404);
            await app.get(ProcessQueueService).enqueue(ProcessType.ISSUE_READ_GRANT, { orderUuid: randomUUID(), request: { uuid: randomUUID(), reference: "example-100001" }, requester: "example-requester", signer: null, fileUuid: uuid, rendition: "audio", expiresInSeconds: null, maxUses: null });
            await drainQueue(app, [ProcessType.ISSUE_READ_GRANT]);

            const [issued] = (await outboxEvents(app)).filter((event) => event.name === "read_grant_issued");

            expect(issued!.payload).toMatchObject({ grant: { rendition: "play_720p" } });
        }
    });

    it("gives the lightest rendition when none is served, so that the reader sees the failure, and the one asked for by its key as it is", async () => {
        const uuid = await videoFile(false, "240p,360p");

        fake.pullZoneStatus = 503;
        expect((await request("POST", `/v1/files/${uuid}/grants`, { rendition: "audio" })).body).toMatchObject({ rendition: "play_240p" });

        fake.pullZoneStatus = null;
        fake.brokenFiles.set("play_240p.mp4", 404);
        expect((await request("POST", `/v1/files/${uuid}/grants`, { rendition: "play_240p" })).body).toMatchObject({ rendition: "play_240p" });
    });

    it("passes a range on to the pull zone of a library that cannot sign, and a range outside the video as 416 without using the grant", async () => {
        const uuid = await videoFile(false);
        const issued = await grant(uuid, { rendition: "play_360p" });
        const read = async (range: string) => await app.inject({ method: "GET", url: issued.path, headers: { range } });

        expect(await read("bytes=4-")).toMatchObject({ statusCode: 206, body: "video", headers: { "content-range": "bytes 4-8/9", "accept-ranges": "bytes" } });
        expect(await read("bytes=-3")).toMatchObject({ statusCode: 206, body: "deo" });

        const uses = (await app.get(PrismaService).accessGrant.findUniqueOrThrow({ where: { uuid: issued.uuid } })).uses;
        const outside = await read("bytes=50-");

        expect(outside.statusCode).toBe(416);
        expect(outside.headers["content-range"]).toBe("bytes */9");
        expect((await app.get(PrismaService).accessGrant.findUniqueOrThrow({ where: { uuid: issued.uuid } })).uses).toBe(uses);
    });

    it("counts a use only once the answer is ready, and answers a failing provider as such, never as a missing file", async () => {
        const uuid = await videoFile(false);
        const once = await grant(uuid, { max_uses: 1 });
        const uses = async (): Promise<number> => (await app.get(PrismaService).accessGrant.findUniqueOrThrow({ where: { uuid: once.uuid } })).uses;

        fake.pullZoneStatus = 503;

        const unavailable = await request("GET", once.path, undefined, null);

        expect(unavailable.status).toBe(503);
        expect(unavailable.headers["retry-after"]).toBe("5");
        expect(unavailable.body).toMatchObject({ code: "provider_unavailable" });

        fake.pullZoneStatus = 403;
        expect(await request("GET", once.path, undefined, null)).toMatchObject({ status: 502, body: { code: "provider_error" } });
        expect(await uses()).toBe(0);

        fake.pullZoneStatus = null;
        expect((await request("GET", once.path, undefined, null)).status).toBe(200);
        expect(await uses()).toBe(1);
        expect(await request("GET", once.path, undefined, null)).toMatchObject({ status: 410, body: { code: "grant_gone", reason: "exhausted" } });
    });

    it("tells the status of a grant, computed by the database clock, and keeps the first revocation", async () => {
        const uuid = await videoFile(false);
        const issued = await grant(uuid, { expires_in_seconds: 600 });
        const prisma = app.get(PrismaService);
        const now = (await prisma.$queryRaw<{ now: Date }[]>`SELECT now() AS "now"`)[0]!.now;

        expect(Math.abs(Date.parse(issued.expires_at) - (now.getTime() + 600_000))).toBeLessThan(5000);
        expect((await request("GET", `/v1/grants/${issued.uuid}`)).body).toMatchObject({ uuid: issued.uuid, file_uuid: uuid, status: "active", uses: 0, revoked_at: null });

        expect((await request("DELETE", `/v1/grants/${issued.uuid}`)).status).toBe(204);

        const first = (await request("GET", `/v1/grants/${issued.uuid}`)).body!;

        await new Promise((resolve) => setTimeout(resolve, 20));
        expect((await request("DELETE", `/v1/grants/${issued.uuid}`)).status).toBe(204);
        expect((await request("GET", `/v1/grants/${issued.uuid}`)).body).toMatchObject({ status: "revoked", revoked_at: first.revoked_at });
        expect(await request("GET", issued.path, undefined, null)).toMatchObject({ status: 410, body: { code: "grant_gone", reason: "revoked" } });

        const late = await grant(uuid);

        await prisma.accessGrant.update({ where: { uuid: late.uuid }, data: { expiresAt: new Date(now.getTime() - 1000) } });
        expect((await request("GET", `/v1/grants/${late.uuid}`)).body).toMatchObject({ status: "expired" });
        expect(await request("GET", late.path, undefined, null)).toMatchObject({ status: 410, body: { code: "grant_gone", reason: "expired" } });
        expect(await request("GET", `/v1/content/${"A".repeat(43)}`, undefined, null)).toMatchObject({ status: 404, body: { code: "grant_not_found" } });
        expect(await request("GET", "/v1/grants/00000000-0000-4000-8000-000000000000")).toMatchObject({ status: 404, body: { code: "grant_not_found" } });
    });

    it("cuts a streamed read when its grant is revoked", async () => {
        const uuid = await videoFile(false);
        const issued = await grant(uuid);

        fake.stallsPullZone = true;

        const reading = app.inject({ method: "GET", url: issued.path });

        await new Promise((resolve) => setTimeout(resolve, 300));
        expect((await request("DELETE", `/v1/grants/${issued.uuid}`)).status).toBe(204);

        const started = Date.now();

        await reading.catch(() => undefined);

        expect(Date.now() - started).toBeLessThan(5000);
    });
});
