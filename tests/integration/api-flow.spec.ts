import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { createTestApplication, outboxEvents, resetDatabase, writeKeys } from "../support/test-application";
import { multipartForm } from "../support/multipart-form";
import type { TestKey } from "../support/types/test-application.types";

describe("the API with the local provider", () => {
    let app: NestFastifyApplication;
    let keys: Record<string, TestKey>;

    beforeAll(async () => {
        keys = await writeKeys([
            { id: "admin" },
            { id: "reader", scopes: ["files:read"] },
            { id: "other-library", libraries: ["local/other"] },
            { id: "one-library", libraries: ["local/media"] },
            { id: "one-provider", libraries: ["local"] },
        ]);
        app = await createTestApplication();
    });

    afterAll(async () => {
        await app.close();
    });

    beforeEach(async () => {
        await resetDatabase(app);
    });

    const request = async (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, key: TestKey | null, body?: unknown, headers: Record<string, string> = {}) => {
        const response = await app.inject({
            method,
            url,
            headers: { ...(key ? key.header : {}), ...(body !== undefined && typeof body !== "string" && !Buffer.isBuffer(body) ? { "content-type": "application/json" } : {}), ...headers },
            payload: body === undefined ? undefined : typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body),
        });

        return { status: response.statusCode, headers: response.headers, body: response.body ? safeJson(response.body) : null, raw: response.rawPayload };
    };

    const registerLibrary = async (directory = "media") => await request("POST", "/v1/libraries/local", keys.admin!, { name: "Example library", local: { directory } });

    const uploadFile = async (content: Buffer, extra: Record<string, unknown> = {}) => {
        const created = await request("POST", "/v1/libraries/local/media/files", keys.admin!, { name: "lesson-01.mp4", media_type: "video/mp4", ...extra });
        const url = new URL((created.body as { upload: { url: string } }).upload.url);
        const uploaded = await request("PUT", url.pathname, null, content, { "content-type": "video/mp4" });

        return { created, uploaded, uuid: (created.body as { file: { uuid: string } }).file.uuid };
    };

    it("refuses a request without a credential and one with a wrong key", async () => {
        expect((await request("GET", "/v1/libraries", null)).status).toBe(401);
        expect((await request("GET", "/v1/libraries", { id: "x", token: "x", header: { authorization: "Bearer fmk_admin.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" } })).status).toBe(401);
    });

    it("answers 403 when the key lacks the scope of the route", async () => {
        const answer = await request("POST", "/v1/libraries/local", keys.reader!, { name: "Example library", local: { directory: "media" } });

        expect(answer.status).toBe(403);
        expect(answer.body).toMatchObject({ code: "insufficient_scope", status: 403 });
        expect(answer.headers["content-type"]).toContain("application/problem+json");
    });

    it("registers a library once and publishes the fact", async () => {
        const first = await registerLibrary();

        expect(first.status).toBe(201);
        expect(first.body).toMatchObject({ provider: "local", external_id: "media", name: "Example library", local: { directory: "media" }, capabilities: expect.arrayContaining(["listing"]) });
        expect(first.body).not.toHaveProperty("key");
        expect(first.body).not.toHaveProperty("settings");
        expect((await registerLibrary()).body).toMatchObject({ status: 409, code: "library_exists" });

        const events = await outboxEvents(app);

        expect(events.map((event) => event.name)).toEqual(["library_registered"]);
        expect(events[0]!.payload).toMatchObject({ library: { provider: "local", external_id: "media", name: "Example library" } });
        expect(events[0]!.payload.library).not.toHaveProperty("key");
    });

    it("names a library by its provider and by what identifies it there", async () => {
        const register = async (body: Record<string, unknown>) => await request("POST", "/v1/libraries/local", keys.admin!, body);

        expect((await register({ name: "Course videos", local: { directory: "one" } })).body).toMatchObject({ provider: "local", external_id: "one" });
        expect((await register({ name: "Other", local: { directory: "one" } })).body).toMatchObject({ status: 409, code: "library_exists" });
        expect((await request("GET", "/v1/libraries/local/one", keys.reader!)).body).toMatchObject({ provider: "local", external_id: "one", name: "Course videos", local: { directory: "one" } });
        expect((await request("GET", "/v1/libraries/local/two", keys.reader!)).status).toBe(404);
        expect((await request("GET", "/v1/libraries/s3/one", keys.reader!)).status).toBe(404);
        expect((await request("PATCH", "/v1/libraries/local/one", keys.admin!, { name: "Renamed" })).body).toMatchObject({ provider: "local", external_id: "one", name: "Renamed" });
        expect((await request("PATCH", "/v1/libraries/local/one", keys.admin!, { external_id: "another" })).status).toBe(400);
        expect((await request("PATCH", "/v1/libraries/local/one", keys.admin!, { provider: "s3" })).status).toBe(400);
        expect((await request("PATCH", "/v1/libraries/local/one", keys.admin!, {})).status).toBe(400);
        expect((await request("PATCH", "/v1/libraries/local/one", keys.admin!, { local: { directory: "elsewhere" } })).body).toMatchObject({ status: 422, code: "library_place_fixed" });
        expect((await request("PATCH", "/v1/libraries/local/one", keys.admin!, { local: { directory: "one", prefix: "2026" } })).body).toMatchObject({ local: { directory: "one", prefix: "2026" } });
        expect((await request("DELETE", "/v1/libraries/local/one", keys.admin!)).status).toBe(204);
        expect((await request("GET", "/v1/libraries/local/one", keys.reader!)).status).toBe(404);
    });

    it("takes an identifier with characters an address has to encode, and gives it back as it is", async () => {
        const registered = await request("POST", "/v1/libraries/s3", keys.admin!, { name: "Encoded", s3: { bucket: "año#1?x=y%z" } });

        expect(registered.body).toMatchObject({ provider: "s3", external_id: "año#1?x=y%z" });

        const address = `/v1/libraries/s3/${encodeURIComponent("año#1?x=y%z")}`;

        expect((await request("GET", address, keys.reader!)).body).toMatchObject({ external_id: "año#1?x=y%z", s3: { bucket: "año#1?x=y%z" } });
        expect((await request("GET", "/v1/libraries/s3/año#1?x=y%z", keys.reader!)).status).toBe(404);
        expect((await request("POST", `${address}/folders`, keys.admin!, { path: "one" })).status).toBe(201);
        expect((await request("GET", `${address}/folders`, keys.reader!)).body).toMatchObject({ data: [{ path: "one", files: 0 }] });

        for (const bucket of [".", "..", "a/b", "a\\b", "has space", ""]) {
            expect((await request("POST", "/v1/libraries/s3", keys.admin!, { name: "x", s3: { bucket } })).status, bucket).toBe(400);
        }
    });

    it("lists the libraries of every provider, or of one alone", async () => {
        await request("POST", "/v1/libraries/local", keys.admin!, { name: "Second", local: { directory: "two" } });
        await request("POST", "/v1/libraries/local", keys.admin!, { name: "First", local: { directory: "one" } });
        await request("POST", "/v1/libraries/s3", keys.admin!, { name: "Bucket", s3: { bucket: "one", region: "eu-west-1" } });

        const names = async (url: string, key = keys.reader!) => ((await request("GET", url, key)).body as { data: { provider: string; external_id: string }[] }).data.map((one) => `${one.provider}/${one.external_id}`);

        expect(await names("/v1/libraries")).toEqual(["local/one", "local/two", "s3/one"]);
        expect(await names("/v1/libraries/local")).toEqual(["local/one", "local/two"]);
        expect(await names("/v1/libraries/s3")).toEqual(["s3/one"]);
        expect(await names("/v1/libraries/gcs")).toEqual([]);
        expect((await request("GET", "/v1/libraries/local?limit=1&page=2", keys.reader!)).body).toMatchObject({
            data: [{ provider: "local", external_id: "two" }],
            pagination: { page: 2, limit: 1, total: 2, totalPages: 2, hasNext: false, hasPrev: true },
            _links: { self: { href: "http://files.test/v1/libraries/local?page=2&limit=1" }, prev: { href: "http://files.test/v1/libraries/local?page=1&limit=1" } },
        });
        expect((await request("GET", "/v1/libraries/unknown", keys.reader!)).status).toBe(404);
        expect((await request("GET", "/v1/libraries/local?cursor=x", keys.reader!)).status).toBe(400);
        expect((await request("POST", "/v1/libraries/unknown", keys.admin!, { name: "x", unknown: { id: "x" } })).body).toMatchObject({ status: 422, code: "provider_not_available" });
        expect((await request("POST", "/v1/libraries", keys.admin!, { provider: "local", name: "x", local: { directory: "three" } })).status).toBe(404);
    });

    it("takes what is of the provider only in the block of that provider", async () => {
        const register = async (body: Record<string, unknown>) => await request("POST", "/v1/libraries/local", keys.admin!, { name: "Media", ...body });

        expect((await register({})).body).toMatchObject({ status: 400, detail: expect.stringContaining("local is required") });
        expect((await register({ local: {} })).body).toMatchObject({ status: 400, detail: expect.stringContaining("local.directory is required") });
        expect((await register({ local: { directory: "media", region: "eu" } })).body).toMatchObject({ status: 400, detail: expect.stringContaining("local") });
        expect((await register({ s3: { bucket: "media" } })).body).toMatchObject({ status: 400, detail: expect.stringContaining("unknown fields: s3") });
        expect((await register({ external_id: "media" })).status).toBe(400);
        expect((await register({ provider: "local", local: { directory: "media" } })).body).toMatchObject({ status: 400, detail: expect.stringContaining("unknown fields: provider") });
        expect((await register({ key: "media", local: { directory: "media" } })).status).toBe(400);
        expect((await register({ local: { directory: "media" }, settings: {} })).status).toBe(400);
        expect((await register({ local: { directory: "has space" } })).status).toBe(400);
        expect((await register({ local: { directory: "media" } })).status).toBe(201);
    });

    it("describes its providers so that a client can register a library of any of them", async () => {
        const listed = await request("GET", "/v1/providers", keys.reader!);
        const all = (listed.body as { data: { provider: string; block: string }[] }).data;

        expect(listed.body).toMatchObject({ pagination: { page: 1, total: all.length }, _links: { self: { href: "http://files.test/v1/providers?page=1&limit=50" } } });
        expect(all.map((one) => [one.provider, one.block])).toEqual(expect.arrayContaining([["bunny-stream", "bunny_stream"], ["bunny-storage", "bunny_storage"], ["s3", "s3"], ["azure-blob", "azure_blob"], ["local", "local"]]));

        const stream = await request("GET", "/v1/providers/bunny-stream", keys.reader!);

        expect(stream.body).toMatchObject({
            provider: "bunny-stream",
            title: "Bunny Stream",
            block: "bunny_stream",
            capabilities: expect.arrayContaining(["renditions", "webhooks"]),
            library: { identifier: "library_id", schema: { type: "object", required: ["library_id"], additionalProperties: false, properties: { library_id: { type: "string" }, cdn_hostname: { type: "string" }, collection_id: { type: "string" } } } },
            file: { identifier: "video_id" },
            credentials: [{ name: "api_key", required: true }, { name: "token_key", required: false }, { name: "webhook_secret", required: false }],
        });
        expect((await request("GET", "/v1/providers/s3", keys.reader!)).body).toMatchObject({ block: "s3", library: { identifier: "bucket" }, file: { identifier: "key" } });
        expect((await request("GET", "/v1/providers/unknown", keys.reader!)).status).toBe(404);
        expect((await request("GET", "/v1/providers", null)).status).toBe(401);
    });

    it("hides libraries the key may not see, as if they did not exist", async () => {
        await registerLibrary();

        expect((await request("GET", "/v1/libraries/local/media", keys["other-library"]!)).status).toBe(404);
        expect((await request("GET", "/v1/libraries/local/media/files", keys["other-library"]!)).status).toBe(404);
        expect((await request("GET", "/v1/libraries", keys["other-library"]!)).body).toEqual({ data: [], pagination: { page: 1, limit: 50, total: 0, totalPages: 0, hasNext: false, hasPrev: false }, _links: { self: { href: "http://files.test/v1/libraries?page=1&limit=50" }, first: { href: "http://files.test/v1/libraries?page=1&limit=50" }, last: { href: "http://files.test/v1/libraries?page=1&limit=50" } } });
        expect((await request("GET", "/v1/libraries/local", keys["other-library"]!)).body).toMatchObject({ data: [], pagination: { total: 0 } });
        expect((await request("GET", "/v1/libraries?cursor=x", keys.admin!)).status).toBe(400);
    });

    it("lets a key see one library, or every library of a provider, and nothing else", async () => {
        await registerLibrary();
        await registerLibrary("other");
        await request("POST", "/v1/libraries/s3", keys.admin!, { name: "Bucket", s3: { bucket: "media", region: "eu-west-1" } });

        const seen = async (key: TestKey, url = "/v1/libraries") => ((await request("GET", url, key)).body as { data: { provider: string; external_id: string }[] }).data.map((one) => `${one.provider}/${one.external_id}`);

        expect(await seen(keys["one-library"]!)).toEqual(["local/media"]);
        expect(await seen(keys["one-provider"]!)).toEqual(["local/media", "local/other"]);
        expect(await seen(keys["one-provider"]!, "/v1/libraries/s3")).toEqual([]);
        expect((await request("GET", "/v1/libraries/local/media", keys["one-library"]!)).status).toBe(200);
        expect((await request("GET", "/v1/libraries/local/other", keys["one-library"]!)).status).toBe(404);
        expect((await request("GET", "/v1/libraries/s3/media", keys["one-library"]!)).status).toBe(404);
        expect((await request("GET", "/v1/libraries/s3/media", keys["one-provider"]!)).status).toBe(404);
        expect((await request("POST", "/v1/libraries/local", keys["one-library"]!, { name: "x", local: { directory: "third" } })).status).toBe(404);
        expect((await request("POST", "/v1/libraries/local", keys["one-provider"]!, { name: "x", local: { directory: "third" } })).status).toBe(201);
        expect((await request("POST", "/v1/libraries/s3", keys["one-provider"]!, { name: "x", s3: { bucket: "third", region: "eu-west-1" } })).status).toBe(404);
    });

    it("rejects a body with fields the contract does not have", async () => {
        const answer = await request("POST", "/v1/libraries/local", keys.admin!, { name: "x", local: { directory: "media" }, owner: "someone" });

        expect(answer.status).toBe(400);
        expect(answer.body).toMatchObject({ code: "invalid_request" });
    });

    it("creates a file, receives its content through the service and makes it available", async () => {
        await registerLibrary();

        const content = Buffer.from("example content of a video");
        const { created, uploaded, uuid } = await uploadFile(content, { folder: "courses/2026", metadata: { unit: "01", languages: "es" } });

        expect(created.status).toBe(201);
        expect(created.body).toMatchObject({ file: { status: "pending_upload", expires_at: expect.any(String), metadata: { unit: "01", languages: "es" } }, upload: { protocol: "put" } });
        expect((created.body as { file: object }).file).not.toHaveProperty("languages");
        expect(uploaded.status).toBe(200);
        expect(uploaded.body).toMatchObject({ uuid, status: "available" });

        const file = await request("GET", `/v1/files/${uuid}?include=renditions,attachments`, keys.reader!);

        expect(file.body).toMatchObject({ uuid, status: "available", size_bytes: content.length, folder: "courses/2026", library: { provider: "local", external_id: "media" }, local: { path: `files/${uuid}/content` }, renditions: [{ key: "original", has_video: true }], attachments: [] });
        expect(file.body).not.toHaveProperty("provider");
        expect(file.body).not.toHaveProperty("duration_seconds");
        expect(file.body).not.toHaveProperty("media");
        expect((await outboxEvents(app)).map((event) => event.name)).toEqual(["library_registered", "file_created", "file_available"]);
    });

    it("does not accept the content of a file twice", async () => {
        await registerLibrary();

        const created = await request("POST", "/v1/libraries/local/media/files", keys.admin!, { name: "a.mp4", media_type: "video/mp4" });
        const path = new URL((created.body as { upload: { url: string } }).upload.url).pathname;

        expect((await request("PUT", path, null, Buffer.from("one"), { "content-type": "video/mp4" })).status).toBe(200);
        expect((await request("PUT", path, null, Buffer.from("two"), { "content-type": "video/mp4" })).status).toBe(404);
    });

    it("publishes file_updated with only what changed, and nothing when nothing did", async () => {
        await registerLibrary();

        const { uuid } = await uploadFile(Buffer.from("x"), { name: "a.mp4" });

        expect((await request("PATCH", `/v1/files/${uuid}`, keys.admin!, { name: "b.mp4", metadata: {} })).status).toBe(200);
        expect((await request("PATCH", `/v1/files/${uuid}`, keys.admin!, { name: "b.mp4" })).status).toBe(200);

        const updates = (await outboxEvents(app)).filter((event) => event.name === "file_updated");

        expect(updates).toHaveLength(1);
        expect(updates[0]!.payload).toMatchObject({ changes: { name: "b.mp4" } });
        expect(updates[0]!.payload.changes).not.toHaveProperty("metadata");
    });

    it("creates a file and receives its content in one form", async () => {
        await registerLibrary();

        const content = Buffer.from("example content of a video sent in a form");
        const form = multipartForm([
            { name: "name", value: "Lesson 01" },
            { name: "folder", value: "courses/2026" },
            { name: "metadata", value: JSON.stringify({ unit: "01" }) },
            { name: "file", filename: "lesson-01.mp4", type: "video/mp4", content },
        ]);
        const answer = await request("POST", "/v1/libraries/local/media/files/upload", keys.admin!, form.body, { "content-type": form.type });

        expect(answer.status).toBe(201);
        expect(answer.body).toMatchObject({ file: { name: "Lesson 01", media_type: "video/mp4", status: "available", size_bytes: content.length, folder: "courses/2026", metadata: { unit: "01" } } });

        const uuid = (answer.body as { file: { uuid: string } }).file.uuid;
        const read = await request("GET", `/v1/files/${uuid}?include=renditions`, keys.reader!);

        expect(read.body).toMatchObject({ status: "available", renditions: [{ key: "original" }] });
        expect((await outboxEvents(app)).map((event) => event.name)).toEqual(["library_registered", "file_created", "file_available"]);
    });

    it("takes the name and the media type of the file sent when the form leaves them out", async () => {
        await registerLibrary();

        const form = multipartForm([{ name: "file", filename: "lesson-02.mp4", type: "video/mp4", content: Buffer.from("x") }]);
        const answer = await request("POST", "/v1/libraries/local/media/files/upload", keys.admin!, form.body, { "content-type": form.type });

        expect(answer.status).toBe(201);
        expect(answer.body).toMatchObject({ file: { name: "lesson-02.mp4", media_type: "video/mp4", status: "available" } });
    });

    it("takes the fields of the form in any order, also after the file", async () => {
        await registerLibrary();

        const content = Buffer.from("example content sent before its description");
        const form = multipartForm([
            { name: "folder", value: "courses/2026" },
            { name: "file", filename: "lesson-03.mp4", type: "video/mp4", content },
            { name: "metadata", value: JSON.stringify({ unit: "03" }) },
            { name: "name", value: "Lesson 03" },
        ]);
        const answer = await request("POST", "/v1/libraries/local/media/files/upload", keys.admin!, form.body, { "content-type": form.type });

        expect(answer.status).toBe(201);
        expect(answer.body).toMatchObject({ file: { name: "Lesson 03", media_type: "video/mp4", status: "available", size_bytes: content.length, folder: "courses/2026", metadata: { unit: "03" } } });

        const uuid = (answer.body as { file: { uuid: string } }).file.uuid;

        expect((await request("GET", `/v1/files/${uuid}`, keys.reader!)).body).toMatchObject({ name: "Lesson 03", metadata: { unit: "03" } });
    });

    it("refuses a form without its file, with wrong fields before or after it or with the media type after it, and leaves nothing behind", async () => {
        await registerLibrary();

        const file = { name: "file", filename: "a.mp4", type: "video/mp4", content: Buffer.from("x") };
        const send = async (parts: Parameters<typeof multipartForm>[0], key = keys.admin!) => {
            const form = multipartForm(parts);

            return await request("POST", "/v1/libraries/local/media/files/upload", key, form.body, { "content-type": form.type });
        };

        expect((await send([{ name: "name", value: "a" }])).body).toMatchObject({ status: 400, code: "invalid_request", detail: expect.stringContaining("no file") });
        expect((await send([file, { name: "media_type", value: "audio/mpeg" }])).body).toMatchObject({ status: 400, detail: expect.stringContaining("media_type") });
        expect((await send([file, { name: "owner", value: "someone" }])).status).toBe(400);
        expect((await send([file, { name: "metadata", value: "not json" }])).body).toMatchObject({ status: 400, detail: expect.stringContaining("JSON") });
        expect((await send([{ name: "owner", value: "someone" }, file])).status).toBe(400);
        expect((await send([{ name: "metadata", value: "not json" }, file])).body).toMatchObject({ status: 400, detail: expect.stringContaining("JSON") });
        expect((await send([{ name: "languages", value: "es" }, file])).status).toBe(400);
        expect((await send([{ ...file, name: "video" }])).status).toBe(400);
        expect((await send([file], keys.reader!)).status).toBe(403);
        expect((await request("POST", "/v1/libraries/local/media/files/upload", keys.admin!, { name: "a" })).status).toBe(400);
        expect((await request("GET", "/v1/libraries/local/media/files", keys.reader!)).body).toMatchObject({ data: [], pagination: { total: 0 } });
    });

    it("validates metadata and folders, and takes no languages: they are not the business of a file manager", async () => {
        await registerLibrary();

        const tooMany = Object.fromEntries(Array.from({ length: 65 }, (_, index) => [`k${index}`, "v"]));

        expect((await request("POST", "/v1/libraries/local/media/files", keys.admin!, { name: "a", media_type: "video/mp4", languages: ["es"] })).status).toBe(400);
        expect((await request("POST", "/v1/libraries/local/media/files", keys.admin!, { name: "a", media_type: "video/mp4", metadata: tooMany })).status).toBe(400);
        expect((await request("POST", "/v1/libraries/local/media/files", keys.admin!, { name: "a", media_type: "video/mp4", folder: "../up" })).status).toBe(400);
    });

    it("gives a read grant that works for its uses and then answers 410", async () => {
        await registerLibrary();

        const content = Buffer.from("content read through a grant");
        const { uuid } = await uploadFile(content);
        const grant = await request("POST", `/v1/files/${uuid}/grants`, keys.admin!, { max_uses: 1 });
        const path = new URL((grant.body as { url: string }).url).pathname;
        const first = await request("GET", path, null);

        expect(grant.status).toBe(201);
        expect(first.status).toBe(200);
        expect(first.raw.equals(content)).toBe(true);
        expect((await request("GET", path, null)).status).toBe(410);
        expect((await request("GET", "/v1/content/not-a-token", null)).status).toBe(404);

        const { AuditService } = await import("../../src/modules/audit/audit.service");

        await app.get(AuditService).flush();

        expect((await request("GET", "/v1/operations/metrics", keys.admin!)).body).toMatchObject({ grants: { created: 1, redeemed: 1, refused: 1 } });
        expect((await request("GET", "/v1/operations/metrics", keys.admin!, undefined, { accept: "text/plain" })).body).toEqual(expect.stringContaining("file_manager_grants_refused_last_hour 1"));
    });

    it("gives a grant for the lightest rendition with audio when asked for audio", async () => {
        await registerLibrary();

        const { uuid } = await uploadFile(Buffer.from("x"));
        const grant = await request("POST", `/v1/files/${uuid}/grants`, keys.admin!, { rendition: "audio" });

        expect(grant.status).toBe(201);
        expect(grant.body).toMatchObject({ file_uuid: uuid, rendition: "original" });
    });

    it("stops a revoked grant at once", async () => {
        await registerLibrary();

        const { uuid } = await uploadFile(Buffer.from("x"));
        const grant = await request("POST", `/v1/files/${uuid}/grants`, keys.admin!, {});
        const body = grant.body as { uuid: string; url: string };

        expect((await request("DELETE", `/v1/grants/${body.uuid}`, keys.admin!)).status).toBe(204);
        expect((await request("GET", new URL(body.url).pathname, null)).status).toBe(410);
    });

    it("stores attachments with conditions and serves their sheet or their content", async () => {
        await registerLibrary();

        const { uuid } = await uploadFile(Buffer.from("x"));
        const url = `/v1/files/${uuid}/attachments/caption/es-auto`;
        const caption = { media_type: "text/vtt", language: "es", origin: "generated", content: "WEBVTT\n\n00:00.000 --> 00:01.000\nHola\n" };
        const created = await request("PUT", url, keys.admin!, caption, { "if-none-match": "*" });
        const etag = created.headers.etag as string;

        expect(created.status).toBe(201);
        expect((await request("PUT", url, keys.admin!, caption, { "if-none-match": "*" })).status).toBe(412);
        expect((await request("PUT", url, keys.admin!, { ...caption, content: "WEBVTT\n" }, { "if-match": '"0000000000000000000000000000000000000000000000000000000000000000"' })).status).toBe(412);
        expect((await request("PUT", url, keys.admin!, { ...caption, content: "WEBVTT\n" }, { "if-match": etag })).status).toBe(200);
        expect((await request("GET", url, keys.reader!, undefined, { accept: "text/vtt" })).body).toBe("WEBVTT\n");
        expect((await request("GET", url, keys.reader!)).body).toMatchObject({ kind: "caption", key: "es-auto", language: "es", origin: "generated" });
        expect((await request("DELETE", url, keys.admin!, undefined, { "if-match": etag })).status).toBe(412);
        expect((await request("DELETE", url, keys.admin!, undefined, { "if-match": (await request("GET", url, keys.reader!)).headers.etag as string })).status).toBe(204);
        expect((await outboxEvents(app)).filter((event) => event.name.startsWith("attachment_")).map((event) => event.name)).toEqual(["attachment_stored", "attachment_stored", "attachment_removed"]);
    });

    it("stores a batch of attachments and reports the items whose condition fails", async () => {
        await registerLibrary();

        const { uuid } = await uploadFile(Buffer.from("x"));
        const item = (key: string) => ({ kind: "caption", key, media_type: "text/vtt", content: "WEBVTT\n", if_none_match: "*" });

        expect((await request("POST", `/v1/files/${uuid}/attachments/batch`, keys.admin!, { items: [item("es"), item("en")] })).status).toBe(200);
        expect((await request("POST", `/v1/files/${uuid}/attachments/batch`, keys.admin!, { items: [item("fr"), item("es")] })).body).toEqual({ results: [expect.objectContaining({ key: "fr", status: "stored" }), { kind: "caption", key: "es", status: "precondition_failed" }] });
        expect(((await request("GET", `/v1/files/${uuid}/attachments`, keys.reader!)).body as { data: unknown[] }).data).toHaveLength(3);
    });

    it("lists the attachments of one kind in a HAL page", async () => {
        await registerLibrary();

        const { uuid } = await uploadFile(Buffer.from("x"));
        const items = [
            { kind: "caption", key: "es", media_type: "text/vtt", content: "WEBVTT\n" },
            { kind: "caption", key: "en", media_type: "text/vtt", content: "WEBVTT\n" },
            { kind: "transcript", key: "es", media_type: "text/plain", content: "Hola" },
        ];

        await request("POST", `/v1/files/${uuid}/attachments/batch`, keys.admin!, { items });

        const captions = await request("GET", `/v1/files/${uuid}/attachments?kind=caption`, keys.reader!);

        expect(captions.body).toMatchObject({ data: [expect.objectContaining({ kind: "caption", key: "en" }), expect.objectContaining({ kind: "caption", key: "es" })], pagination: { total: 2, hasNext: false } });
        expect((await request("GET", `/v1/files/${uuid}/attachments?cursor=x`, keys.reader!)).status).toBe(400);
    });

    it("lists files newest first, page by page, with filters", async () => {
        await registerLibrary();

        for (let index = 0; index < 5; index++) await uploadFile(Buffer.from(`file ${index}`), { name: `f${index}.mp4`, folder: index % 2 ? "odd" : "even" });

        const names = (body: unknown): string[] => (body as { data: { name: string }[] }).data.map((item) => item.name);
        const first = await request("GET", "/v1/libraries/local/media/files?limit=2&folder=even&page=1", keys.reader!);
        const keyset = await request("GET", "/v1/libraries/local/media/files?limit=2&folder=even", keys.reader!);
        const third = await request("GET", "/v1/libraries/local/media/files?limit=2&page=3", keys.reader!);
        const byCursor = await request("GET", "/v1/libraries/local/media/files?limit=2&cursor=", keys.reader!);
        const nextCursor = (byCursor.body as { pagination: { nextCursor: string } }).pagination.nextCursor;
        const second = await request("GET", `/v1/libraries/local/media/files?limit=2&cursor=${nextCursor}`, keys.reader!);

        expect(first.body).toMatchObject({ pagination: { page: 1, limit: 2, total: 3, totalPages: 2, hasNext: true, hasPrev: false }, _links: { next: { href: "http://files.test/v1/libraries/local/media/files?folder=even&page=2&limit=2" } } });
        expect(names(first.body)).toEqual(["f4.mp4", "f2.mp4"]);
        expect(names(keyset.body)).toEqual(["f4.mp4", "f2.mp4"]);
        expect(keyset.body).toMatchObject({ pagination: { page: 1, limit: 2, total: 3, hasNext: true, hasPrev: false, nextCursor: expect.any(String) }, _links: { next: { href: expect.stringContaining("cursor=") } } });
        expect(keyset.body).not.toHaveProperty("_links.last");
        expect(names(third.body)).toEqual(["f0.mp4"]);
        expect(third.body).toMatchObject({ pagination: { page: 3, total: 5, hasNext: false, hasPrev: true } });
        expect(names(byCursor.body)).toEqual(["f4.mp4", "f3.mp4"]);
        expect(names(second.body)).toEqual(["f2.mp4", "f1.mp4"]);
        expect(second.body).toMatchObject({ pagination: { hasNext: true, nextCursor: expect.any(String) }, _links: { next: expect.anything() } });
        expect((await request("GET", "/v1/libraries/local/media/files?cursor=garbage", keys.reader!)).status).toBe(400);
        expect((await request("GET", "/v1/libraries/local/media/files?page=1&cursor=", keys.reader!)).status).toBe(400);
    });

    it("filters the file list by uuid, status, media type and text of the name, uuid or provider id", async () => {
        await registerLibrary();
        const lesson = await uploadFile(Buffer.from("1"), { name: "Lesson 01.mp4" });
        const summary = await uploadFile(Buffer.from("2"), { name: "Summary.pdf", media_type: "application/pdf" });
        await request("POST", "/v1/libraries/local/media/files", keys.admin!, { name: "lesson 02.mp4", media_type: "video/mp4" });

        const names = async (query: string) => ((await request("GET", `/v1/libraries/local/media/files?${query}`, keys.reader!)).body as { data: { name: string }[] }).data.map((item) => item.name).sort();

        expect(await names("status=pending_upload")).toEqual(["lesson 02.mp4"]);
        expect(await names("status=available")).toEqual(["Lesson 01.mp4", "Summary.pdf"]);
        expect(await names("media_type=video/*")).toEqual(["Lesson 01.mp4", "lesson 02.mp4"]);
        expect(await names("q=LESSON")).toEqual(["Lesson 01.mp4", "lesson 02.mp4"]);
        expect(await names("q=lesson&status=available&media_type=video/mp4")).toEqual(["Lesson 01.mp4"]);
        expect(await names(`uuid=${lesson.uuid}`)).toEqual(["Lesson 01.mp4"]);
        expect(await names(`uuid=${lesson.uuid},${summary.uuid}`)).toEqual(["Lesson 01.mp4", "Summary.pdf"]);
        expect(await names(`uuid=${lesson.uuid}&uuid=${summary.uuid}&status=available&media_type=application/pdf`)).toEqual(["Summary.pdf"]);
        expect(await names(`q=${summary.uuid.toUpperCase()}`)).toEqual(["Summary.pdf"]);

        const { PrismaService } = await import("../../src/database/prisma.service");
        const reference = (await app.get(PrismaService).file.findFirstOrThrow({ where: { uuid: lesson.uuid } })).providerRef;

        expect(await names(`q=${encodeURIComponent(reference)}`)).toEqual(["Lesson 01.mp4"]);
        expect((await request("GET", "/v1/libraries/local/media/files?uuid=not-a-uuid", keys.reader!)).status).toBe(400);
        expect((await request("GET", "/v1/libraries/local/media/files?status=gone", keys.reader!)).status).toBe(400);
        expect((await request("GET", "/v1/libraries/local/media/files?language=es", keys.reader!)).status).toBe(400);
    });

    it("reads, changes and deletes files in batches", async () => {
        await registerLibrary();

        const one = await uploadFile(Buffer.from("1"), { name: "one.mp4" });
        const two = await uploadFile(Buffer.from("2"), { name: "two.mp4" });
        const missing = "00000000-0000-4000-8000-000000000000";
        const read = await request("POST", "/v1/files/batch/get", keys.reader!, { uuids: [one.uuid, missing] });
        const changed = await request("POST", "/v1/files/batch/update", keys.admin!, { items: [{ uuid: one.uuid, changes: { name: "uno.mp4" } }, { uuid: missing, changes: { name: "x" } }] });
        const deleted = await request("POST", "/v1/files/batch/delete", keys.admin!, { uuids: [one.uuid, two.uuid] });

        expect(read.body).toMatchObject({ items: [{ uuid: one.uuid }], not_found: [missing] });
        expect(changed.body).toMatchObject({ results: [{ uuid: one.uuid, status: "updated" }, { uuid: missing, status: "not_found" }] });
        expect(deleted.status).toBe(200);
        expect((deleted.body as { results: { status: string }[] }).results.map((one) => one.status)).toEqual(["deleted", "deleted"]);
        expect((await request("GET", `/v1/files/${one.uuid}`, keys.reader!))).toMatchObject({ status: 410, body: { code: "file_deleted", reason: "deleted" } });
        expect((await request("GET", `/v1/files/${missing}`, keys.reader!))).toMatchObject({ status: 404, body: { code: "not_found" } });
    });

    it("keeps folders and refuses to delete one that holds files", async () => {
        await registerLibrary();
        await uploadFile(Buffer.from("x"), { folder: "courses/2026" });

        expect((await request("POST", "/v1/libraries/local/media/folders", keys.admin!, { path: "empty" })).status).toBe(201);
        expect((await request("GET", "/v1/libraries/local/media/folders", keys.reader!)).body).toMatchObject({ data: [{ path: "courses/2026", files: 1 }, { path: "empty", files: 0 }], pagination: { total: 2 } });
        expect((await request("GET", "/v1/libraries/local/media/folders?limit=1&page=2", keys.reader!)).body).toMatchObject({ data: [{ path: "empty", files: 0 }], pagination: { page: 2, total: 2, hasNext: false, hasPrev: true } });
        expect((await request("POST", "/v1/libraries/local/media/folders", keys.admin!, { path: "courses/2026/term-1" })).status).toBe(201);
        expect((await request("GET", "/v1/libraries/local/media/folders?parent=courses", keys.reader!)).body).toMatchObject({ data: [{ path: "courses/2026", files: 1 }] });
        expect((await request("GET", "/v1/libraries/local/media/folders?parent=courses/2026", keys.reader!)).body).toMatchObject({ data: [{ path: "courses/2026/term-1", files: 0 }] });
        expect((await request("GET", "/v1/libraries/local/media/folders?cursor=x", keys.reader!)).status).toBe(400);
        expect((await request("DELETE", "/v1/libraries/local/media/folders?path=courses/2026/term-1", keys.admin!)).status).toBe(204);
        expect((await request("DELETE", "/v1/libraries/local/media/folders?path=courses", keys.admin!)).status).toBe(409);
        expect((await request("DELETE", "/v1/libraries/local/media/folders?path=empty", keys.admin!)).status).toBe(204);
    });

    it("refreshes a file and forgets it when the provider no longer has it", async () => {
        await registerLibrary();

        const { uuid } = await uploadFile(Buffer.from("x"));

        expect((await request("POST", `/v1/files/${uuid}/refresh`, keys.admin!)).status).toBe(200);

        const { rmSync } = await import("node:fs");
        const pathModule = await import("node:path");

        rmSync(pathModule.join(process.env.LOCAL_STORAGE_ROOT!, "media"), { recursive: true, force: true });

        expect((await request("POST", `/v1/files/${uuid}/refresh`, keys.admin!)).status).toBe(404);
        expect((await outboxEvents(app)).map((event) => event.name)).toContain("file_deleted");
    });

    it("answers health without credentials and the queue only with its scope", async () => {
        expect((await request("GET", "/health/live", null)).body).toEqual({ status: "ok" });
        expect((await request("GET", "/health/ready", null)).body).toMatchObject({ status: "ok" });
        expect((await request("GET", "/v1/operations/queue", keys.reader!)).status).toBe(403);
        expect((await request("GET", "/v1/operations/queue", keys.admin!)).status).toBe(200);
        expect((await request("GET", "/v1/operations/metrics", keys.admin!, undefined, { accept: "text/plain" })).body).toEqual(expect.stringContaining("file_manager_queue_pending"));
    });

    it("writes every refusal to the audit log", async () => {
        await request("GET", "/v1/libraries", null);

        const { PrismaService } = await import("../../src/database/prisma.service");
        const { AuditService } = await import("../../src/modules/audit/audit.service");

        await app.get(AuditService).flush();

        const lines = await app.get(PrismaService).auditLog.findMany();

        expect(lines).toContainEqual(expect.objectContaining({ subject: "anonymous", action: "GET /v1/libraries", target: "api", result: "unauthorized" }));
        expect(JSON.stringify(lines.map((line) => ({ ...line, id: String(line.id) })))).not.toContain("fmk_");
    });
});

/**
 * Reads a body as JSON when it is JSON.
 *
 * @param body - The body.
 * @returns The value, or the text.
 */
function safeJson(body: string): unknown {
    try {
        return JSON.parse(body);
    } catch {
        return body;
    }
}
