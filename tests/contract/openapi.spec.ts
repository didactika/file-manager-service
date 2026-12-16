import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { OpenApiContract } from "../support/contract";
import { multipartForm } from "../support/multipart-form";
import type { RecordedAnswer } from "../support/types/contract.types";
import { createTestApplication, resetDatabase, writeKeys } from "../support/test-application";
import type { TestKey } from "../support/types/test-application.types";

describe("the OpenAPI contract", () => {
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
        await resetDatabase(app);
    });

    afterAll(async () => {
        await app.close();
    });

    /**
     * Calls the API and records the answer with the route template it matched.
     *
     * @param method - The method.
     * @param url - The address.
     * @param route - The route template of the contract.
     * @param key - The key, or null.
     * @param body - The body.
     * @param headers - More headers.
     * @returns The answer.
     */
    const call = async (method: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, route: string, key: TestKey | null, body?: unknown, headers: Record<string, string> = {}): Promise<RecordedAnswer> => {
        const raw = Buffer.isBuffer(body);
        const response = await app.inject({
            method,
            url,
            headers: { ...(key ? key.header : {}), ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}), ...headers },
            payload: body === undefined ? undefined : raw ? (body as Buffer) : JSON.stringify(body),
        });
        const contentType = String(response.headers["content-type"] ?? "");
        const answer = { method, route, status: response.statusCode, contentType, body: contentType.includes("json") && response.body ? JSON.parse(response.body) : response.body };

        answers.push(answer);

        return answer;
    };

    it("answers every operation as the contract describes", async () => {
        await call("GET", "/health/live", "/health/live", null);
        await call("GET", "/health/ready", "/health/ready", null);
        await call("GET", "/v1/providers", "/v1/providers", reader);
        await call("GET", "/v1/providers?page=0", "/v1/providers", reader);
        await call("GET", "/v1/providers/local", "/v1/providers/{provider}", reader);
        await call("GET", "/v1/providers/bunny-stream", "/v1/providers/{provider}", reader);
        await call("GET", "/v1/providers/unknown", "/v1/providers/{provider}", reader);
        await call("GET", "/v1/libraries", "/v1/libraries", null);
        await call("POST", "/v1/libraries/local", "/v1/libraries/{provider}", reader, { name: "Example library", local: { directory: "media" } });
        await call("POST", "/v1/libraries/local", "/v1/libraries/{provider}", admin, { name: "Example library", local: { directory: "media" } });
        await call("POST", "/v1/libraries/local", "/v1/libraries/{provider}", admin, { name: "Example library", local: { directory: "media" } });
        await call("POST", "/v1/libraries/local", "/v1/libraries/{provider}", admin, { name: "Example library" });
        await call("POST", "/v1/libraries/unknown", "/v1/libraries/{provider}", admin, { name: "Example library", unknown: {} });
        await call("GET", "/v1/libraries/local", "/v1/libraries/{provider}", reader);
        await call("GET", "/v1/libraries/local?page=2&limit=1", "/v1/libraries/{provider}", reader);
        await call("GET", "/v1/libraries/local?cursor=x", "/v1/libraries/{provider}", reader);
        await call("GET", "/v1/libraries/unknown", "/v1/libraries/{provider}", reader);
        await call("GET", "/v1/libraries/local", "/v1/libraries/{provider}", null);
        await call("GET", "/v1/libraries", "/v1/libraries", reader);
        await call("GET", "/v1/libraries?page=2&limit=1", "/v1/libraries", reader);
        await call("GET", "/v1/libraries/local/media", "/v1/libraries/{provider}/{external_id}", reader);
        await call("GET", "/v1/libraries/local/missing", "/v1/libraries/{provider}/{external_id}", reader);
        await call("PATCH", "/v1/libraries/local/media", "/v1/libraries/{provider}/{external_id}", admin, { name: "Renamed library" });
        await call("PATCH", "/v1/libraries/local/media", "/v1/libraries/{provider}/{external_id}", admin, { local: { prefix: "2026" } });
        await call("PUT", "/v1/libraries/local/media/credentials", "/v1/libraries/{provider}/{external_id}/credentials", admin, { credentials: {} });
        await call("GET", "/v1/providers/bunny-stream/video-libraries", "/v1/providers/bunny-stream/video-libraries", admin);
        await call("GET", "/v1/providers/bunny-stream/video-libraries?page=2&limit=1", "/v1/providers/bunny-stream/video-libraries", admin);
        await call("GET", "/v1/providers/bunny-stream/video-libraries", "/v1/providers/bunny-stream/video-libraries", reader);
        await call("POST", "/v1/providers/bunny-stream/video-libraries", "/v1/providers/bunny-stream/video-libraries", admin, { name: "Example courses" });
        await call("POST", "/v1/providers/bunny-stream/video-libraries", "/v1/providers/bunny-stream/video-libraries", admin, {});
        await call("POST", "/v1/providers/bunny-stream/video-libraries/100002/registration", "/v1/providers/bunny-stream/video-libraries/{id}/registration", admin, {});
        await call("PUT", "/v1/providers/bunny-stream/video-libraries/100002/webhook", "/v1/providers/bunny-stream/video-libraries/{id}/webhook", admin);
        await call("PUT", "/v1/providers/bunny-stream/video-libraries/999999/webhook", "/v1/providers/bunny-stream/video-libraries/{id}/webhook", admin);
        await call("PUT", "/v1/providers/bunny-stream/video-libraries/100002/webhook", "/v1/providers/bunny-stream/video-libraries/{id}/webhook", reader);
        await call("POST", "/v1/providers/bunny-storage/storage-zones", "/v1/providers/bunny-storage/storage-zones", admin, { name: "example-documents" });

        const created = await call("POST", "/v1/libraries/local/media/files", "/v1/libraries/{provider}/{external_id}/files", admin, { name: "lesson.mp4", media_type: "video/mp4", folder: "courses/2026", metadata: { unit: "01" } });
        const uuid = (created.body as { file: { uuid: string } }).file.uuid;
        const upload = new URL((created.body as { upload: { url: string } }).upload.url).pathname;

        await call("PUT", upload, "/v1/uploads/{token}", null, Buffer.from("example content"), { "content-type": "video/mp4" });

        const form = multipartForm([{ name: "folder", value: "courses/2026" }, { name: "file", filename: "lesson-02.mp4", type: "video/mp4", content: Buffer.from("example content") }]);
        const noFile = multipartForm([{ name: "name", value: "lesson-03.mp4" }]);

        await call("POST", "/v1/libraries/local/media/files/upload", "/v1/libraries/{provider}/{external_id}/files/upload", admin, form.body, { "content-type": form.type });
        await call("POST", "/v1/libraries/local/media/files/upload", "/v1/libraries/{provider}/{external_id}/files/upload", admin, noFile.body, { "content-type": noFile.type });
        await call("GET", "/v1/libraries/local/media/files?limit=10&include=renditions,attachments", "/v1/libraries/{provider}/{external_id}/files", reader);
        await call("GET", "/v1/libraries/local/media/files?cursor=eyJjcmVhdGVkX2F0IjoiMjA5OS0wMS0wMVQwMDowMDowMC4wMDBaIiwidXVpZCI6ImZmZmZmZmZmLWZmZmYtNGZmZi04ZmZmLWZmZmZmZmZmZmZmZiJ9&limit=1", "/v1/libraries/{provider}/{external_id}/files", reader);
        await call("GET", "/v1/libraries/local/media/files?page=1&cursor=x", "/v1/libraries/{provider}/{external_id}/files", reader);
        await call("GET", `/v1/files/${uuid}?include=renditions,attachments`, "/v1/files/{uuid}", reader);
        await call("PATCH", `/v1/files/${uuid}`, "/v1/files/{uuid}", admin, { name: "lesson-01.mp4" });
        await call("POST", `/v1/files/${uuid}/refresh`, "/v1/files/{uuid}/refresh", admin);
        await call("POST", "/v1/files/batch/get", "/v1/files/batch/get", reader, { uuids: [uuid, "00000000-0000-4000-8000-000000000000"] });
        await call("POST", "/v1/files/batch/update", "/v1/files/batch/update", admin, { items: [{ uuid, changes: { metadata: { unit: "02" } } }] });
        await call("GET", "/v1/libraries/local/media/folders", "/v1/libraries/{provider}/{external_id}/folders", reader);
        await call("GET", "/v1/libraries/local/media/folders?page=1&limit=1", "/v1/libraries/{provider}/{external_id}/folders", reader);
        await call("POST", "/v1/libraries/local/media/folders", "/v1/libraries/{provider}/{external_id}/folders", admin, { path: "drafts" });
        await call("DELETE", "/v1/libraries/local/media/folders?path=drafts", "/v1/libraries/{provider}/{external_id}/folders", admin);
        await call("PUT", `/v1/files/${uuid}/attachments/caption/es`, "/v1/files/{uuid}/attachments/{kind}/{key}", admin, { media_type: "text/vtt", language: "es", content: "WEBVTT\n" }, { "if-none-match": "*" });
        await call("PUT", `/v1/files/${uuid}/attachments/caption/es`, "/v1/files/{uuid}/attachments/{kind}/{key}", admin, { media_type: "text/vtt", language: "es", content: "WEBVTT\n" }, { "if-none-match": "*" });
        await call("POST", `/v1/files/${uuid}/attachments/batch`, "/v1/files/{uuid}/attachments/batch", admin, { items: [{ kind: "caption", key: "en", media_type: "text/vtt", language: "en", content: "WEBVTT\n" }] });
        await call("GET", `/v1/files/${uuid}/attachments`, "/v1/files/{uuid}/attachments", reader);
        await call("GET", `/v1/files/${uuid}/attachments?page=1&limit=1`, "/v1/files/{uuid}/attachments", reader);
        await call("GET", `/v1/files/${uuid}/attachments/caption/es`, "/v1/files/{uuid}/attachments/{kind}/{key}", reader);
        await call("DELETE", `/v1/files/${uuid}/attachments/caption/en`, "/v1/files/{uuid}/attachments/{kind}/{key}", admin);

        const grant = await call("POST", `/v1/files/${uuid}/grants`, "/v1/files/{uuid}/grants", admin, { max_uses: 1 });
        const content = new URL((grant.body as { url: string }).url).pathname;

        await call("HEAD", content, "/v1/content/{token}", null);
        await call("GET", content, "/v1/content/{token}", null, undefined, { range: "bytes=0-3" });
        await call("GET", content, "/v1/content/{token}", null);
        await call("HEAD", content, "/v1/content/{token}", null);
        await call("GET", `/v1/grants/${(grant.body as { uuid: string }).uuid}`, "/v1/grants/{uuid}", admin);
        await call("DELETE", `/v1/grants/${(grant.body as { uuid: string }).uuid}`, "/v1/grants/{uuid}", admin);
        await call("GET", `/v1/grants/${(grant.body as { uuid: string }).uuid}`, "/v1/grants/{uuid}", admin);

        const task = await call("POST", "/v1/libraries/local/media/sync", "/v1/libraries/{provider}/{external_id}/sync", admin);

        await call("GET", `/v1/tasks/${(task.body as { uuid: string }).uuid}`, "/v1/tasks/{uuid}", reader);
        await call("POST", "/v1/providers/local/webhooks/media", "/v1/providers/{provider}/webhooks/{external_id}", null, {});
        for (const document of ["openapi.json", "openapi.yaml", "asyncapi.json", "asyncapi.yaml"]) {
            await call("GET", `/v1/${document}`, `/v1/${document}`, reader);
            await call("GET", `/v1/${document}`, `/v1/${document}`, null);
        }

        await call("GET", "/v1/operations/queue", "/v1/operations/queue", admin);
        await call("GET", "/v1/operations/metrics", "/v1/operations/metrics", admin);
        await call("POST", "/v1/files/batch/delete", "/v1/files/batch/delete", admin, { uuids: [uuid] });
        await call("DELETE", `/v1/files/${uuid}`, "/v1/files/{uuid}", admin);
        await call("DELETE", "/v1/libraries/local/media", "/v1/libraries/{provider}/{external_id}", admin);

        const problems = answers.flatMap((answer) => contract.check(answer));

        expect(problems).toEqual([]);
    });

    it("has every route of the service and no route the service lacks", () => {
        const served = new Set(answers.map((answer) => `${answer.method} ${answer.route}`));
        const declared = contract.operations();

        expect(declared.filter((operation) => !served.has(operation))).toEqual([]);
        expect([...served].filter((operation) => !declared.includes(operation))).toEqual([]);
    });
});
