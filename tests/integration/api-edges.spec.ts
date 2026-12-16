import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { existsSync } from "node:fs";
import path from "node:path";
import { PassThrough } from "node:stream";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaService } from "../../src/database/prisma.service";
import { OpenApiContract } from "../support/contract";
import { multipartForm } from "../support/multipart-form";
import { createTestApplication, outboxEvents, resetDatabase, writeKeys } from "../support/test-application";
import type { RecordedAnswer } from "../support/types/contract.types";
import type { TestKey } from "../support/types/test-application.types";

describe("the API at its edges", () => {
    const contract = new OpenApiContract();
    const answers: RecordedAnswer[] = [];
    let app: NestFastifyApplication;
    let admin: TestKey;
    let reader: TestKey;

    beforeAll(async () => {
        const keys = await writeKeys([{ id: "admin" }, { id: "reader", scopes: ["files:read"] }]);

        admin = keys.admin!;
        reader = keys.reader!;
        app = await createTestApplication();
    });

    afterAll(async () => {
        await app.close();
    });

    beforeEach(async () => {
        await resetDatabase(app);
        await call("POST", "/v1/libraries/local", "/v1/libraries/{provider}", admin, { name: "Example library", local: { directory: "media" } });
    });

    afterEach(() => {
        const problems = answers.flatMap((answer) => contract.check(answer));

        answers.length = 0;
        expect(problems).toEqual([]);
    });

    /**
     * Calls the API and records the answer against the contract.
     *
     * @param method - The method.
     * @param url - The address.
     * @param route - The route of the contract, or null for an address the contract does not have.
     * @param key - The key, or null.
     * @param body - A JSON body, a raw one, or nothing.
     * @param headers - More headers.
     * @returns The answer.
     */
    const call = async (method: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, route: string | null, key: TestKey | null, body?: unknown, headers: Record<string, string> = {}) => {
        const raw = typeof body === "string" || Buffer.isBuffer(body);
        const response = await app.inject({
            method,
            url,
            headers: { ...(key ? key.header : {}), ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}), ...headers },
            payload: body === undefined ? undefined : raw ? (body as string | Buffer) : JSON.stringify(body),
        });
        const contentType = String(response.headers["content-type"] ?? "");
        const parsed = contentType.includes("json") && response.body ? JSON.parse(response.body) as Record<string, unknown> : response.body;

        if (route) answers.push({ method, route, status: response.statusCode, contentType, body: parsed });

        return { status: response.statusCode, headers: response.headers, body: parsed as Record<string, unknown>, raw: response.body };
    };

    const createFile = async (name = "lesson-01.mp4", content: string | null = "0123456789abcdefghij") => {
        const created = await call("POST", "/v1/libraries/local/media/files", "/v1/libraries/{provider}/{external_id}/files", admin, { name, media_type: "video/mp4" });
        const uuid = String((created.body.file as { uuid: string }).uuid);
        const upload = new URL(String((created.body.upload as { url: string }).url)).pathname;

        if (content !== null) expect((await call("PUT", upload, "/v1/uploads/{token}", null, Buffer.from(content), { "content-type": "video/mp4" })).status).toBe(200);

        return { uuid, upload };
    };

    const grantOf = async (uuid: string, body: Record<string, unknown> = {}) => {
        const created = await call("POST", `/v1/files/${uuid}/grants`, "/v1/files/{uuid}/grants", admin, body);

        return { uuid: String(created.body.uuid), path: new URL(String(created.body.url)).pathname };
    };

    const usesOf = async (grant: string): Promise<number> => (await app.get(PrismaService).accessGrant.findUniqueOrThrow({ where: { uuid: grant } })).uses;

    const fileRows = async (): Promise<number> => await app.get(PrismaService).file.count();

    it("refuses U+0000 anywhere in a request with 400 instead of failing in the database", async () => {
        const nul = "lesson\u0000.mp4";
        const before = await fileRows();

        for (const [method, url, route, body] of [
            ["POST", "/v1/libraries/local/media/files", "/v1/libraries/{provider}/{external_id}/files", { name: nul, media_type: "video/mp4" }],
            ["POST", "/v1/libraries/local/media/files", "/v1/libraries/{provider}/{external_id}/files", { name: "lesson.mp4", media_type: "video/mp4", metadata: { unit: "0\u00001" } }],
            ["PATCH", "/v1/libraries/local/media", "/v1/libraries/{provider}/{external_id}", { name: "Example\u0000" }],
            ["POST", "/v1/libraries/local", "/v1/libraries/{provider}", { name: "Other", local: { directory: "other", prefix: "a\u0000b" } }],
            ["PUT", "/v1/libraries/local/media/credentials", "/v1/libraries/{provider}/{external_id}/credentials", { credentials: { "x\u0000": "y" } }],
            ["GET", "/v1/libraries/local/media/files?q=lesson%00", "/v1/libraries/{provider}/{external_id}/files", undefined],
            ["GET", "/v1/libraries/local/media/files?folder=a%00b", "/v1/libraries/{provider}/{external_id}/files", undefined],
            ["GET", "/v1/libraries/local/me%00dia", "/v1/libraries/{provider}/{external_id}", undefined],
        ] as const) {
            const answer = await call(method, url, route, admin, body);

            expect(answer.status, `${method} ${url}`).toBe(400);
            expect(answer.body).toMatchObject({ code: "invalid_request" });
        }

        const named = multipartForm([{ name: "name", value: nul }, { name: "file", filename: "lesson.mp4", type: "video/mp4", content: Buffer.from("content") }]);
        const filename = multipartForm([{ name: "file", filename: nul, type: "video/mp4", content: Buffer.from("content") }]);

        for (const form of [named, filename]) {
            expect((await call("POST", "/v1/libraries/local/media/files/upload", "/v1/libraries/{provider}/{external_id}/files/upload", admin, form.body, { "content-type": form.type })).body).toMatchObject({ status: 400, code: "invalid_request" });
        }

        expect(await fileRows()).toBe(before);
    });

    it("refuses broken UTF-16 in any text with 400", async () => {
        for (const [method, url, route, body] of [
            ["POST", "/v1/libraries/local/media/files", "/v1/libraries/{provider}/{external_id}/files", { name: "lesson \ud800.mp4", media_type: "video/mp4" }],
            ["POST", "/v1/libraries/local/media/files", "/v1/libraries/{provider}/{external_id}/files", { name: "lesson.mp4", media_type: "video/mp4", metadata: { unit: "\udc00" } }],
            ["PATCH", "/v1/libraries/local/media", "/v1/libraries/{provider}/{external_id}", { name: "Example \ud83d" }],
        ] as const) {
            expect((await call(method, url, route, admin, body)).body, `${method} ${url}`).toMatchObject({ status: 400, code: "invalid_request" });
        }

        expect((await call("POST", "/v1/libraries/local/media/files", "/v1/libraries/{provider}/{external_id}/files", admin, { name: "lesson 📚.mp4", media_type: "video/mp4" })).status).toBe(201);
    });

    it("registers a library once when two registrations race", async () => {
        const answers = await Promise.all(Array.from({ length: 4 }, () => call("POST", "/v1/libraries/local", "/v1/libraries/{provider}", admin, { name: "Raced", local: { directory: "raced" } })));

        expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409, 409, 409]);
        expect((await outboxEvents(app)).filter((event) => event.name === "library_registered" && (event.payload.library as { external_id: string }).external_id === "raced")).toHaveLength(1);
    });

    it("reads page and limit only as decimal digits", async () => {
        for (const query of ["page=0x10", "limit=1e1", "limit=%207", "page=1.0", "page=99999999999999999"]) {
            expect((await call("GET", `/v1/libraries?${query}`, "/v1/libraries", reader)).status, query).toBe(400);
            expect((await call("GET", `/v1/libraries/local/media/files?${query}`, "/v1/libraries/{provider}/{external_id}/files", reader)).status, query).toBe(400);
        }

        expect((await call("GET", "/v1/libraries?page=1&limit=10", "/v1/libraries", reader)).status).toBe(200);
    });

    it("refuses a cursor it did not write with 400, whatever it holds", async () => {
        for (const forged of [{ created_at: "yesterday", uuid: "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e" }, { created_at: "2026-12-11T09:00:00.000Z", uuid: "not-a-uuid" }, [1], "x"]) {
            const cursor = Buffer.from(JSON.stringify(forged)).toString("base64url");

            expect((await call("GET", `/v1/libraries/local/media/files?cursor=${cursor}`, "/v1/libraries/{provider}/{external_id}/files", reader)).body).toMatchObject({ status: 400, code: "invalid_request", detail: "cursor is not valid." });
        }
    });

    it("tells with HEAD what a grant gives without using it", async () => {
        const { uuid } = await createFile();
        const once = await grantOf(uuid, { max_uses: 1 });
        const head = await call("HEAD", once.path, "/v1/content/{token}", null);

        expect(head.status).toBe(200);
        expect(head.headers).toMatchObject({ "content-type": "video/mp4", "content-length": "20", "accept-ranges": "bytes" });
        expect(head.raw).toBe("");
        expect(await usesOf(once.uuid)).toBe(0);
        expect((await call("HEAD", once.path, "/v1/content/{token}", null)).status).toBe(200);
        expect((await call("GET", once.path, "/v1/content/{token}", null)).raw).toBe("0123456789abcdefghij");
        expect((await call("HEAD", once.path, "/v1/content/{token}", null)).status).toBe(410);
        expect((await call("HEAD", "/v1/content/l2ObDTyviJdVwMfE7qxNF0KI1PiZWx91X7ZySamEJu8", "/v1/content/{token}", null)).status).toBe(404);

        const revoked = await grantOf(uuid);

        await call("DELETE", `/v1/grants/${revoked.uuid}`, "/v1/grants/{uuid}", admin);
        expect((await call("HEAD", revoked.path, "/v1/content/{token}", null)).status).toBe(410);
    });

    it("serves one range of a streamed content, ignores what it cannot serve and refuses a range outside it without using the grant", async () => {
        const { uuid } = await createFile();
        const grant = await grantOf(uuid);
        const read = async (range: string) => await call("GET", grant.path, "/v1/content/{token}", null, undefined, { range });

        expect(await read("bytes=0-3")).toMatchObject({ status: 206, raw: "0123", headers: { "content-range": "bytes 0-3/20", "content-length": "4", "accept-ranges": "bytes" } });
        expect(await read("bytes=-5")).toMatchObject({ status: 206, raw: "fghij", headers: { "content-range": "bytes 15-19/20" } });
        expect(await read("bytes=15-")).toMatchObject({ status: 206, raw: "fghij", headers: { "content-range": "bytes 15-19/20" } });
        expect(await read("bytes=10-400")).toMatchObject({ status: 206, raw: "abcdefghij", headers: { "content-range": "bytes 10-19/20" } });

        for (const ignored of ["bytes=0-1,4-5", "bytes=5-2", "items=0-1", "bytes=x-y", "bytes=-"]) {
            expect(await read(ignored), ignored).toMatchObject({ status: 200, raw: "0123456789abcdefghij", headers: { "content-length": "20" } });
        }

        const uses = await usesOf(grant.uuid);

        for (const outside of ["bytes=20-", "bytes=100-200", "bytes=-0"]) {
            expect(await read(outside), outside).toMatchObject({ status: 416, headers: { "content-range": "bytes */20" }, body: { code: "range_not_satisfiable" } });
        }

        expect(await usesOf(grant.uuid)).toBe(uses);
    });

    it("deletes a file once when two deletions race, and publishes file_deleted once", async () => {
        const { uuid } = await createFile();
        const [one, two] = await Promise.all([
            call("DELETE", `/v1/files/${uuid}`, "/v1/files/{uuid}", admin),
            call("DELETE", `/v1/files/${uuid}`, "/v1/files/{uuid}", admin),
        ]);

        expect([one.status, two.status].sort()).toEqual([204, 410]);
        expect((await outboxEvents(app)).filter((event) => event.name === "file_deleted")).toHaveLength(1);

        const files = await Promise.all([createFile("a.mp4"), createFile("b.mp4"), createFile("c.mp4")]);
        const uuids = files.map((file) => file.uuid);
        const batches = await Promise.all([
            call("POST", "/v1/files/batch/delete", "/v1/files/batch/delete", admin, { uuids: [uuids[0], uuids[1]] }),
            call("POST", "/v1/files/batch/delete", "/v1/files/batch/delete", admin, { uuids: [uuids[1], uuids[2]] }),
            call("DELETE", `/v1/files/${uuids[1]}`, "/v1/files/{uuid}", admin),
        ]);
        const deleted = batches.slice(0, 2).flatMap((batch) => (batch.body.results as { uuid: string; status: string }[]).filter((result) => result.status === "deleted").map((result) => result.uuid));
        const single = batches[2]!.status === 204 ? [uuids[1]] : [];

        expect([...deleted, ...single].sort()).toEqual([...uuids].sort());
        expect((await outboxEvents(app)).filter((event) => event.name === "file_deleted").map((event) => (event.payload.file as { uuid: string }).uuid).sort()).toEqual([uuid, ...uuids].sort());
        expect(await app.get(PrismaService).processQueue.count({ where: { type: "PROVIDER_OBJECT_DELETION", status: { not: "CANCELED" } } })).toBe(0);
    });

    it("removes the content of a file deleted while it arrives and answers 410", async () => {
        const { uuid, upload } = await createFile("late.mp4", null);
        const body = new PassThrough();
        const prisma = app.get(PrismaService);
        const sending = app.inject({ method: "PUT", url: upload, headers: { "content-type": "video/mp4" }, payload: body });

        body.write("0123456789");

        for (let wait = 0; wait < 100 && !(await prisma.upload.findFirst({ where: { claimedAt: { not: null } } })); wait++) await new Promise((resolve) => setTimeout(resolve, 20));

        expect((await call("DELETE", `/v1/files/${uuid}`, "/v1/files/{uuid}", admin)).status).toBe(204);

        body.end("abcdefghij");

        const answer = await sending;

        expect(answer.statusCode).toBe(410);
        expect(answer.json()).toMatchObject({ code: "file_deleted", reason: "deleted" });
        answers.push({ method: "PUT", route: "/v1/uploads/{token}", status: answer.statusCode, contentType: String(answer.headers["content-type"]), body: answer.json() });
        expect(existsSync(path.join(process.env.LOCAL_STORAGE_ROOT!, "media", "files", uuid, "content"))).toBe(false);
        expect((await outboxEvents(app)).map((event) => event.name)).not.toContain("file_available");
    });

    it("reaches a library whose identifier is as long as the contract allows, and answers what the router refuses as a problem", async () => {
        const long = "d".repeat(255);

        expect((await call("POST", "/v1/libraries/local", "/v1/libraries/{provider}", admin, { name: "Long", local: { directory: long } })).status).toBe(201);
        expect((await call("GET", `/v1/libraries/local/${long}`, "/v1/libraries/{provider}/{external_id}", reader)).body).toMatchObject({ external_id: long });

        const badUrl = await call("GET", "/v1/files/%E0%A4%A", null, reader);

        expect(badUrl.status).toBe(400);
        expect(badUrl.headers["content-type"]).toContain("application/problem+json");
        expect(badUrl.body).toMatchObject({ status: 400, code: "invalid_request" });

        const tooLong = await call("GET", `/v1/libraries/local/${"d".repeat(4000)}`, null, reader);

        expect(tooLong.status).toBe(414);
        expect(tooLong.headers["content-type"]).toContain("application/problem+json");
        expect(tooLong.body).toMatchObject({ status: 414, code: "uri_too_long" });
    });

    it("takes as many repeated uuid parameters as the contract allows, and no more", async () => {
        const uuids = (count: number) => Array.from({ length: count }, (_, index) => `uuid=00000000-0000-4000-8000-${String(index).padStart(12, "0")}`).join("&");

        expect((await call("GET", `/v1/libraries/local/media/files?${uuids(200)}`, "/v1/libraries/{provider}/{external_id}/files", reader)).status).toBe(200);
        expect((await call("GET", `/v1/libraries/local/media/files?${uuids(201)}`, "/v1/libraries/{provider}/{external_id}/files", reader)).status).toBe(400);
    });

    it("checks base64 content instead of storing what it decodes into", async () => {
        const { uuid } = await createFile();
        const put = async (key: string, body: Record<string, unknown>) => await call("PUT", `/v1/files/${uuid}/attachments/thumbnail/${key}`, "/v1/files/{uuid}/attachments/{kind}/{key}", admin, { media_type: "image/png", encoding: "base64", ...body });

        for (const content of ["!!!", "abc", "ab=c", "====", "aGVsbG8=x"]) {
            expect((await put("bad", { content })).body, content).toMatchObject({ status: 400, code: "invalid_request" });
        }

        expect(await app.get(PrismaService).attachment.count()).toBe(0);
        expect((await put("good", { content: "aGVs\nbG8=" })).body).toMatchObject({ size_bytes: 5 });
        expect((await call("GET", `/v1/files/${uuid}/attachments/thumbnail/good`, "/v1/files/{uuid}/attachments/{kind}/{key}", reader, undefined, { accept: "image/png" })).raw).toBe("hello");
        expect((await call("POST", `/v1/files/${uuid}/attachments/batch`, "/v1/files/{uuid}/attachments/batch", admin, { items: [{ kind: "thumbnail", key: "other", media_type: "image/png", encoding: "base64", content: "%%%" }] })).body).toMatchObject({ status: 400 });
        expect((await put("text", { encoding: "utf-8", media_type: "text/vtt", content: "WEBVTT\u0000" })).status).toBe(400);
    });

    it("evaluates If-Match and If-None-Match as HTTP does, and answers 304 to a reader that has the content", async () => {
        const { uuid } = await createFile();
        const url = `/v1/files/${uuid}/attachments/caption/es`;
        const route = "/v1/files/{uuid}/attachments/{kind}/{key}";
        const put = async (headers: Record<string, string>, content = "WEBVTT\n\nhola\n") => await call("PUT", url, route, admin, { media_type: "text/vtt", language: "es", content }, headers);

        expect((await put({ "if-match": "*" })).status).toBe(412);

        const stored = await put({ "if-none-match": "*" });
        const etag = String(stored.headers.etag);

        expect(stored.status).toBe(201);
        expect((await put({ "if-none-match": etag })).status).toBe(412);
        expect((await put({ "if-none-match": `"${"0".repeat(64)}", W/${etag}` })).status).toBe(412);
        expect((await put({ "if-match": `W/${etag}` })).status).toBe(412);
        expect((await put({ "if-match": `"${"0".repeat(64)}", ${etag}` }, "WEBVTT\n\nhola otra vez\n")).status).toBe(200);

        const current = String((await call("GET", url, route, reader)).headers.etag);

        expect((await put({ "if-match": "*" }, "WEBVTT\n\nhola de nuevo\n")).status).toBe(200);

        const latest = String((await call("GET", url, route, reader)).headers.etag);

        expect(latest).not.toBe(current);
        expect((await put({ "if-none-match": current })).status).toBe(200);

        const now = String((await call("GET", url, route, reader)).headers.etag);
        const record = await call("GET", url, route, reader, undefined, { "if-none-match": now });
        const content = await call("GET", url, route, reader, undefined, { accept: "text/vtt", "if-none-match": `W/${now}` });

        expect(record).toMatchObject({ status: 304, raw: "", headers: { etag: now } });
        expect(content).toMatchObject({ status: 304, raw: "", headers: { etag: now } });
        expect((await call("GET", url, route, reader, undefined, { accept: "text/vtt", "if-none-match": current })).status).toBe(200);
    });

    it("checks the kind and the key of an attachment the same way for every method", async () => {
        const { uuid } = await createFile();

        for (const method of ["GET", "DELETE"] as const) {
            expect((await call(method, `/v1/files/${uuid}/attachments/cap%20tion/es`, "/v1/files/{uuid}/attachments/{kind}/{key}", admin)).body, method).toMatchObject({ status: 400, code: "invalid_request" });
            expect((await call(method, `/v1/files/${uuid}/attachments/${"k".repeat(41)}/es`, "/v1/files/{uuid}/attachments/{kind}/{key}", admin)).status, method).toBe(400);
        }
    });

    it("answers 400 for a malformed uuid in any address, as the contract says", async () => {
        for (const [method, url, route] of [
            ["GET", "/v1/files/not-a-uuid", "/v1/files/{uuid}"],
            ["DELETE", "/v1/files/not-a-uuid", "/v1/files/{uuid}"],
            ["POST", "/v1/files/not-a-uuid/refresh", "/v1/files/{uuid}/refresh"],
            ["GET", "/v1/files/not-a-uuid/attachments/caption/es", "/v1/files/{uuid}/attachments/{kind}/{key}"],
            ["DELETE", "/v1/files/not-a-uuid/attachments/caption/es", "/v1/files/{uuid}/attachments/{kind}/{key}"],
            ["GET", "/v1/grants/not-a-uuid", "/v1/grants/{uuid}"],
            ["DELETE", "/v1/grants/not-a-uuid", "/v1/grants/{uuid}"],
            ["GET", "/v1/tasks/not-a-uuid", "/v1/tasks/{uuid}"],
        ] as const) {
            expect((await call(method, url, route, admin)).body, `${method} ${url}`).toMatchObject({ status: 400, code: "invalid_request" });
        }
    });

    it("refuses a prefix whose parts leave the library", async () => {
        for (const prefix of ["../outside", "a/../../b", "a//b", ".", "a\\b"]) {
            expect((await call("POST", "/v1/libraries/local", "/v1/libraries/{provider}", admin, { name: "Other", local: { directory: "other", prefix } })).status, prefix).toBe(400);
            expect((await call("PATCH", "/v1/libraries/local/media", "/v1/libraries/{provider}/{external_id}", admin, { local: { directory: "media", prefix } })).status, prefix).toBe(400);
        }

        expect((await call("POST", "/v1/libraries/local", "/v1/libraries/{provider}", admin, { name: "Other", local: { directory: "other", prefix: "/2026/courses/" } })).status).toBe(201);
    });

    it("refuses list filters it cannot apply instead of matching nothing", async () => {
        await createFile();

        for (const query of ["folder=courses/2026/", "folder=../x", "media_type=*/*", "media_type=video", "media_type=video/mp4;x=%00"]) {
            expect((await call("GET", `/v1/libraries/local/media/files?${query}`, "/v1/libraries/{provider}/{external_id}/files", reader)).status, query).toBe(400);
        }

        expect(((await call("GET", "/v1/libraries/local/media/files?media_type=video/*", "/v1/libraries/{provider}/{external_id}/files", reader)).body.data as unknown[]).length).toBe(1);
    });

    it("searches names for the text asked for, with % and _ taken literally", async () => {
        await createFile("100% real.mp4");
        await createFile("1000 real.mp4");
        await createFile("a_b.mp4");
        await createFile("axb.mp4");

        const names = async (q: string) => ((await call("GET", `/v1/libraries/local/media/files?q=${encodeURIComponent(q)}`, "/v1/libraries/{provider}/{external_id}/files", reader)).body.data as { name: string }[]).map((file) => file.name).sort();

        expect(await names("100%")).toEqual(["100% real.mp4"]);
        expect(await names("a_b")).toEqual(["a_b.mp4"]);
        expect(await names("\\")).toEqual([]);
    });

    it("answers 415 to a body that is not JSON on a route that takes JSON, and lets an empty one through", async () => {
        const { uuid } = await createFile();

        for (const [type, body] of [["application/xml", "<file/>"], ["application/x-www-form-urlencoded", "name=lesson.mp4"], ["text/plain", "lesson"]] as const) {
            expect((await call("POST", "/v1/libraries/local/media/files", "/v1/libraries/{provider}/{external_id}/files", admin, body, { "content-type": type })).body, type).toMatchObject({ status: 415, code: "unsupported_media_type" });
        }

        expect((await call("POST", `/v1/files/${uuid}/refresh`, "/v1/files/{uuid}/refresh", admin, "", { "content-type": "application/x-www-form-urlencoded" })).status).toBe(200);
    });

    it("sends the security headers of the deployed server on every answer", async () => {
        const answer = await call("GET", "/health/live", "/health/live", null);

        expect(answer.headers).toMatchObject({ "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" });
    });
});
