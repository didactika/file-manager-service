import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { createHmac } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BunnyAccountClient } from "../../src/modules/providers/bunny/account/bunny-account.client";
import type { BunnyAccountSettings } from "../../src/modules/providers/bunny/account/bunny-account.settings";
import type { ProviderCallsService } from "../../src/modules/providers/core/provider-calls.service";
import { FAKE_ACCOUNT_KEY, FakeBunnyAccount } from "../support/fake-bunny-account";
import { FAKE_BUNNY, FakeBunny } from "../support/fake-bunny";
import { createTestApplication, outboxEvents, resetDatabase, writeKeys } from "../support/test-application";
import type { TestKey } from "../support/types/test-application.types";

describe("the Bunny account routes", () => {
    const bunny = new FakeBunny();
    const account = new FakeBunnyAccount();
    let app: NestFastifyApplication;
    let keys: Record<string, TestKey>;

    beforeAll(async () => {
        await bunny.start();
        await account.start();
        Object.assign(process.env, { BUNNY_ACCOUNT_KEY: FAKE_ACCOUNT_KEY, BUNNY_ACCOUNT_API_URL: account.base });
        keys = await writeKeys([{ id: "admin" }, { id: "reader", scopes: ["files:read"] }]);
        app = await createTestApplication();
    });

    afterAll(async () => {
        await app.close();
        await account.stop();
        await bunny.stop();
        delete process.env.BUNNY_ACCOUNT_KEY;
        delete process.env.BUNNY_ACCOUNT_API_URL;
    });

    beforeEach(async () => {
        await resetDatabase(app);
        account.clear();
        bunny.storage.clear();
    });

    const request = async (method: "GET" | "POST" | "PUT", url: string, key: TestKey, body?: unknown) => {
        const response = await app.inject({
            method,
            url,
            headers: { ...key.header, ...(body === undefined ? {} : { "content-type": "application/json" }) },
            payload: body === undefined ? undefined : JSON.stringify(body),
        });

        return { status: response.statusCode, body: response.body ? (JSON.parse(response.body) as Record<string, unknown>) : null };
    };

    const videoSettings = () => ({ api_url: `${bunny.base}/stream-api`, tus_url: `${bunny.base}/tusupload` });

    it("creates a video library at Bunny and registers it with its key and its pull zone", async () => {
        const created = await request("POST", "/v1/providers/bunny-stream/video-libraries", keys.admin!, { name: "Example courses", bunny_stream: videoSettings() });

        expect(created.status).toBe(201);
        expect(created.body).toMatchObject({
            provider: "bunny-stream",
            external_id: FAKE_BUNNY.libraryId,
            name: "Example courses",
            bunny_stream: { library_id: FAKE_BUNNY.libraryId, cdn_hostname: "vz-example.b-cdn.net", api_url: `${bunny.base}/stream-api` },
            credentials: { fields: expect.arrayContaining([expect.objectContaining({ name: "api_key", source: "value", last4: "mple" }), expect.objectContaining({ name: "webhook_secret", source: "value" })]) },
        });
        expect(JSON.stringify(created.body)).not.toContain(FAKE_BUNNY.streamApiKey);
        expect(JSON.stringify(created.body)).not.toContain(FAKE_BUNNY.streamReadOnlyKey);
        expect(created.body).not.toHaveProperty("settings");
        expect(account.webhookOf(FAKE_BUNNY.libraryId)).toBe(`http://files.test/v1/providers/bunny-stream/webhooks/${FAKE_BUNNY.libraryId}`);
        expect((await outboxEvents(app)).map((event) => event.name)).toContain("library_registered");

        const listed = await request("GET", "/v1/providers/bunny-stream/video-libraries", keys.admin!);

        expect(listed.body).toMatchObject({ data: [{ id: FAKE_BUNNY.libraryId, name: "Example courses", library: { provider: "bunny-stream", external_id: FAKE_BUNNY.libraryId } }], pagination: { page: 1, limit: 50, total: 1, totalPages: 1, hasNext: false, hasPrev: false } });
    });

    it("registers a video library that already exists in the account, once", async () => {
        account.addVideoLibrary("Example talks");

        expect((await request("GET", "/v1/providers/bunny-stream/video-libraries", keys.admin!)).body).toMatchObject({ data: [{ id: FAKE_BUNNY.libraryId, name: "Example talks", library: null }], pagination: { page: 1, limit: 50, total: 1, totalPages: 1, hasNext: false, hasPrev: false } });
        expect((await request("GET", "/v1/providers/bunny-stream/video-libraries?cursor=x", keys.admin!)).status).toBe(400);

        const registered = await request("POST", `/v1/providers/bunny-stream/video-libraries/${FAKE_BUNNY.libraryId}/registration`, keys.admin!, { bunny_stream: { ...videoSettings(), cdn_hostname: "media.example.org" } });

        expect(registered.status).toBe(201);
        expect(registered.body).toMatchObject({ provider: "bunny-stream", external_id: FAKE_BUNNY.libraryId, name: "Example talks", bunny_stream: { library_id: FAKE_BUNNY.libraryId, cdn_hostname: "media.example.org" } });

        const again = await request("POST", `/v1/providers/bunny-stream/video-libraries/${FAKE_BUNNY.libraryId}/registration`, keys.admin!, { bunny_stream: videoSettings() });

        expect(again.status).toBe(409);
        expect(again.body).toMatchObject({ code: "library_exists" });
        expect((await request("POST", "/v1/providers/bunny-stream/video-libraries/999999/registration", keys.admin!, {})).status).toBe(404);
    });

    const notify = async (guid: string, key: string) => {
        const body = JSON.stringify({ VideoLibraryId: Number(FAKE_BUNNY.libraryId), VideoGuid: guid, Status: 3 });

        return (await app.inject({ method: "POST", url: `/v1/providers/bunny-stream/webhooks/${FAKE_BUNNY.libraryId}`, headers: { "content-type": "application/json", "x-bunnystream-signature": createHmac("sha256", key).update(body).digest("hex") }, payload: body })).statusCode;
    };

    it("has Bunny notify the service when it registers a video library, and trusts only the signature of that library", async () => {
        account.addVideoLibrary("Example talks");

        const registered = await request("POST", `/v1/providers/bunny-stream/video-libraries/${FAKE_BUNNY.libraryId}/registration`, keys.admin!, { bunny_stream: videoSettings() });

        expect(registered.status).toBe(201);
        expect(registered.body).toMatchObject({ credentials: { fields: expect.arrayContaining([expect.objectContaining({ name: "api_key" }), expect.objectContaining({ name: "webhook_secret" })]) } });
        expect(JSON.stringify(registered.body)).not.toContain(FAKE_BUNNY.streamReadOnlyKey);
        expect(account.webhookOf(FAKE_BUNNY.libraryId)).toBe(`http://files.test/v1/providers/bunny-stream/webhooks/${FAKE_BUNNY.libraryId}`);
        expect(await notify("2b3c4d5e-6f70-4812-9a3b-4c5d6e7f8091", FAKE_BUNNY.streamReadOnlyKey)).toBe(202);
        expect(await notify("2b3c4d5e-6f70-4812-9a3b-4c5d6e7f8091", "another-key-example")).toBe(401);
    });

    it("leaves the webhook of Bunny alone when asked to, and sets it later for a library already registered", async () => {
        account.addVideoLibrary("Example talks");

        expect((await request("POST", `/v1/providers/bunny-stream/video-libraries/${FAKE_BUNNY.libraryId}/registration`, keys.admin!, { bunny_stream: videoSettings(), webhook: false })).status).toBe(201);
        expect(account.webhookOf(FAKE_BUNNY.libraryId)).toBeNull();
        expect(await notify("2b3c4d5e-6f70-4812-9a3b-4c5d6e7f8091", FAKE_BUNNY.streamReadOnlyKey)).toBe(401);

        const set = await request("PUT", `/v1/providers/bunny-stream/video-libraries/${FAKE_BUNNY.libraryId}/webhook`, keys.admin!);

        expect(set.status).toBe(200);
        expect(set.body).toMatchObject({ webhook_url: `http://files.test/v1/providers/bunny-stream/webhooks/${FAKE_BUNNY.libraryId}`, library: { provider: "bunny-stream", external_id: FAKE_BUNNY.libraryId, bunny_stream: { library_id: FAKE_BUNNY.libraryId } } });
        expect(account.webhookOf(FAKE_BUNNY.libraryId)).toBe(`http://files.test/v1/providers/bunny-stream/webhooks/${FAKE_BUNNY.libraryId}`);
        expect(await notify("2b3c4d5e-6f70-4812-9a3b-4c5d6e7f8091", FAKE_BUNNY.streamReadOnlyKey)).toBe(202);
        expect((await request("PUT", "/v1/providers/bunny-stream/video-libraries/999999/webhook", keys.admin!)).status).toBe(404);
        expect((await request("PUT", `/v1/providers/bunny-stream/video-libraries/${FAKE_BUNNY.libraryId}/webhook`, keys.reader!)).status).toBe(403);
    });

    it("creates a storage zone at Bunny and registers it by its name", async () => {
        const created = await request("POST", "/v1/providers/bunny-storage/storage-zones", keys.admin!, { name: FAKE_BUNNY.zone, bunny_storage: { storage_endpoint: `${bunny.base}/storage` } });

        expect(created.status).toBe(201);
        expect(created.body).toMatchObject({ provider: "bunny-storage", external_id: FAKE_BUNNY.zone, bunny_storage: { storage_zone: FAKE_BUNNY.zone }, credentials: { fields: [{ name: "password", source: "value" }] } });

        const taken = await request("POST", "/v1/providers/bunny-storage/storage-zones", keys.admin!, { name: FAKE_BUNNY.zone, bunny_storage: { storage_endpoint: `${bunny.base}/storage` } });

        expect(taken.status).toBe(422);
        expect(taken.body).toMatchObject({ code: "bunny_name_rejected" });
    });

    it("answers 403 without libraries:admin and 400 for a wrong body", async () => {
        expect((await request("GET", "/v1/providers/bunny-stream/video-libraries", keys.reader!)).status).toBe(403);
        expect((await request("POST", "/v1/providers/bunny-storage/storage-zones", keys.admin!, { name: "Not Valid" })).status).toBe(400);
        expect((await request("POST", "/v1/providers/bunny-stream/video-libraries/abc/registration", keys.admin!, {})).status).toBe(400);
        expect((await request("POST", `/v1/providers/bunny-stream/video-libraries/${FAKE_BUNNY.libraryId}/registration`, keys.admin!, { key: "talks", bunny_stream: videoSettings() })).status).toBe(400);
    });

    it("answers 422 bunny_account_not_configured without BUNNY_ACCOUNT_KEY", async () => {
        const settings = { get: () => Promise.resolve({ accessKey: null, apiUrl: account.base }) } as unknown as BunnyAccountSettings;
        const client = new BunnyAccountClient({} as ProviderCallsService, settings);

        await expect(client.videoLibraries()).rejects.toMatchObject({ status: 422, code: "bunny_account_not_configured" });
    });
});
