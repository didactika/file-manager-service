import { createHmac } from "node:crypto";
import { Readable } from "node:stream";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BunnyStorageProvider } from "../../src/modules/providers/bunny/bunny-storage.provider";
import { BunnyStreamProvider } from "../../src/modules/providers/bunny/bunny-stream.provider";
import { ProviderCallDeadline } from "../../src/modules/providers/core/provider-call-deadline";
import { FAKE_BUNNY, FakeBunny } from "../support/fake-bunny";
import { objectStoreContract, testCalls } from "../support/provider-harness";
import type { LibraryContext } from "../../src/types/providers/provider.types";

const fake = new FakeBunny();

beforeAll(async () => {
    await fake.start();
});

afterAll(async () => {
    await fake.stop();
});

/**
 * Reads a stream whole.
 *
 * @param stream - The stream.
 * @returns Its content.
 */
const collect = async (stream: Readable): Promise<Buffer> => {
    const chunks: Buffer[] = [];

    for await (const chunk of stream) chunks.push(chunk as Buffer);

    return Buffer.concat(chunks);
};

describe("Bunny Storage", () => {
    objectStoreContract({
        setup: async () => ({
            provider: new BunnyStorageProvider(testCalls().calls),
            library: {
                key: `${FAKE_BUNNY.zone}`,
                externalId: FAKE_BUNNY.zone,
                settings: { storage_endpoint: `${fake.base}/storage`, pull_zone_url: `${fake.base}/storage-cdn` },
                credentials: { password: FAKE_BUNNY.storagePassword, token_key: FAKE_BUNNY.tokenKey },
            },
        }),
    });

    it("offers signed addresses only when the library has a pull zone and its token key, and never hands out an unsigned one", async () => {
        const provider = new BunnyStorageProvider(testCalls().calls);
        const signed = { externalId: FAKE_BUNNY.zone, settings: { storage_endpoint: `${fake.base}/storage`, pull_zone_url: `${fake.base}/storage-cdn` }, credentials: { password: FAKE_BUNNY.storagePassword, token_key: FAKE_BUNNY.tokenKey } };
        const unsigned = { ...signed, credentials: { password: FAKE_BUNNY.storagePassword } };

        expect(provider.canIn(signed, "signed_urls")).toBe(true);
        expect(provider.canIn(unsigned, "signed_urls")).toBe(false);
        expect(provider.capabilitiesOf(signed.settings, new Set(["password"])).has("signed_urls")).toBe(false);
        expect(await provider.signedReadUrl(unsigned, "files/x/content", "original", new Date(Date.now() + 60_000))).toBeNull();

        const url = new URL((await provider.signedReadUrl(signed, "files/x/content", "original", new Date(Date.now() + 60_000)))!);

        expect(url.searchParams.get("token")).toMatch(/^[A-Za-z0-9_-]{20,}$/);
        expect(Number(url.searchParams.get("expires"))).toBeGreaterThan(Date.now() / 1000);
    });

    it("refuses a library whose password is wrong", async () => {
        const provider = new BunnyStorageProvider(testCalls().calls);

        await expect(provider.verifyLibrary({ externalId: FAKE_BUNNY.zone, settings: { storage_endpoint: `${fake.base}/storage` }, credentials: { password: "wrong" } })).rejects.toMatchObject({ code: "provider_error" });
    });
});

describe("Bunny Stream", () => {
    const provider = (): BunnyStreamProvider => new BunnyStreamProvider(testCalls().calls);
    const library = (): LibraryContext => ({
        externalId: FAKE_BUNNY.libraryId,
        settings: { api_url: `${fake.base}/stream-api`, tus_url: `${fake.base}/tusupload`, cdn_hostname: fake.base.replace("http://", ""), cdn_scheme: "http" },
        credentials: { api_key: FAKE_BUNNY.streamApiKey, token_key: FAKE_BUNNY.tokenKey, webhook_secret: "webhook-secret-example" },
    });

    it("opens its library and refuses a wrong key", async () => {
        await expect(provider().verifyLibrary(library())).resolves.toBeUndefined();
        await expect(provider().verifyLibrary({ ...library(), credentials: { api_key: "wrong" } })).rejects.toMatchObject({ code: "provider_error" });
    });

    it("reserves a video and gives a TUS grant the provider accepts", async () => {
        const reserved = await provider().reserve(library(), { uuid: "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", name: "Lesson 01", mediaType: "video/mp4" });
        const grant = await provider().uploadGrant(library(), reserved.providerRef, { uuid: "x", name: "Lesson 01", mediaType: "video/mp4" }, new Date(Date.now() + 3_600_000));
        const answer = await fetch(grant.url, { method: "POST", headers: grant.headers });

        expect(grant.protocol).toBe("tus");
        expect(answer.status).toBe(201);
        expect(JSON.stringify(grant)).not.toContain(FAKE_BUNNY.streamApiKey);
    });

    it("encodes, describes, offers renditions and signs reading addresses", async () => {
        const content = Buffer.from("example video bytes");
        const reserved = await provider().reserve(library(), { uuid: "x", name: "Lesson 02", mediaType: "video/mp4" });

        expect(await provider().stat(library(), reserved.providerRef)).toMatchObject({ ready: false, failed: false });

        await provider().write(library(), reserved.providerRef, Readable.from([content]), content.length, "video/mp4");

        expect(await provider().stat(library(), reserved.providerRef)).toMatchObject({ ready: true, sizeBytes: content.length, durationSeconds: 12.5 });
        expect((await provider().renditions(library(), reserved.providerRef, "video/mp4", content.length)).map((one) => [one.key, one.height ?? null])).toEqual([["original", null], ["play_240p", 240], ["play_360p", 360]]);

        const url = await provider().signedReadUrl(library(), reserved.providerRef, "play_240p", new Date(Date.now() + 60_000));
        const response = await fetch(url!);

        expect(url).toContain("token=");
        expect(Buffer.from(await response.arrayBuffer()).equals(content)).toBe(true);
        await expect(provider().signedReadUrl(library(), reserved.providerRef, "audio", new Date())).rejects.toMatchObject({ status: 404 });
    });

    it("reads from a library that refuses whoever comes from nowhere", async () => {
        const reserved = await provider().reserve(library(), { uuid: "x", name: "Lesson 04", mediaType: "video/mp4" });
        const content = Buffer.from("video of a guarded library");
        const caption = Buffer.from("WEBVTT\n\n00:00.000 --> 00:01.000\nHello\n");

        await provider().write(library(), reserved.providerRef, Readable.from([content]), content.length, "video/mp4");

        const ref = await provider().putAttachment(library(), reserved.providerRef, { kind: "caption", key: "en", content: caption, mediaType: "text/vtt", language: "en", label: "English" });

        fake.blocksDirectAccess = true;

        try {
            const address = await provider().signedReadUrl(library(), reserved.providerRef, "original", new Date(Date.now() + 60_000));

            expect((await fetch(address!)).status).toBe(403);

            const read = await provider().read(library(), reserved.providerRef, "original");
            const chunks: Buffer[] = [];

            for await (const chunk of read.stream) chunks.push(Buffer.from(chunk as Uint8Array));

            expect(Buffer.concat(chunks).equals(content)).toBe(true);
            expect((await provider().readAttachment(library(), reserved.providerRef, ref)).equals(caption)).toBe(true);
        } finally {
            fake.blocksDirectAccess = false;
        }
    });

    it("keeps captions as attachments and refuses other kinds", async () => {
        const reserved = await provider().reserve(library(), { uuid: "x", name: "Lesson 03", mediaType: "video/mp4" });

        await provider().write(library(), reserved.providerRef, Readable.from([Buffer.from("v")]), 1, "video/mp4");

        const caption = Buffer.from("WEBVTT\n\n00:00.000 --> 00:01.000\nHola\n");
        const ref = await provider().putAttachment(library(), reserved.providerRef, { kind: "caption", key: "es-auto", content: caption, mediaType: "text/vtt", language: "es", label: "Español (auto)" });

        expect((await provider().readAttachment(library(), reserved.providerRef, ref)).equals(caption)).toBe(true);
        await expect(provider().putAttachment(library(), reserved.providerRef, { kind: "thumbnail", key: "default", content: caption, mediaType: "image/png", language: null, label: null })).rejects.toMatchObject({ status: 422 });

        await provider().removeAttachment(library(), reserved.providerRef, ref);

        await expect(provider().readAttachment(library(), reserved.providerRef, ref)).rejects.toMatchObject({ status: 404 });
    });

    it("lists videos page by page with their captions", async () => {
        const first = await provider().list(library(), null, 2);
        const all = [...first.items];
        let cursor = first.next;

        while (cursor) {
            const page = await provider().list(library(), cursor, 2);

            all.push(...page.items);
            cursor = page.next;
        }

        expect(all.length).toBe(fake.videos.size);
        expect(new Set(all.map((item) => item.providerRef)).size).toBe(all.length);
    });

    it("asks the provider to copy a video from an address", async () => {
        const reserved = await provider().reserve(library(), { uuid: "x", name: "Copied", mediaType: "video/mp4" });

        await provider().copyFrom(library(), reserved.providerRef, "https://media.example.org/lesson.mp4");

        expect(await provider().stat(library(), reserved.providerRef)).toMatchObject({ ready: true });
    });

    it("accepts only notices signed for its library", async () => {
        const body = Buffer.from(JSON.stringify({ VideoLibraryId: Number(FAKE_BUNNY.libraryId), VideoGuid: "00000000-0000-4000-8000-000000000001", Status: 3 }));
        const signature = createHmac("sha256", "webhook-secret-example").update(body).digest("hex");
        const other = Buffer.from(JSON.stringify({ VideoLibraryId: 999, VideoGuid: "x", Status: 3 }));

        expect(await provider().verifyNotice(library(), { "x-bunnystream-signature": signature }, body)).toEqual({ providerRef: "00000000-0000-4000-8000-000000000001" });
        expect(await provider().verifyNotice(library(), { "x-bunnystream-signature": "0".repeat(64) }, body)).toBeNull();
        expect(await provider().verifyNotice(library(), {}, body)).toBeNull();
        expect(await provider().verifyNotice(library(), { "x-bunnystream-signature": createHmac("sha256", "webhook-secret-example").update(other).digest("hex") }, other)).toBeNull();
    });

    it("never hands out an address without a signature and an expiry: without token_key the service streams instead", async () => {
        const reserved = await provider().reserve(library(), { uuid: "x", name: "Unsigned", mediaType: "video/mp4" });
        const unsigned = { ...library(), credentials: { api_key: FAKE_BUNNY.streamApiKey } };

        await provider().write(library(), reserved.providerRef, Readable.from([Buffer.from("the video")]), 9, "video/mp4");

        expect(await provider().signedReadUrl(unsigned, reserved.providerRef, "original", new Date(Date.now() + 60_000))).toBeNull();
        expect(provider().canIn(unsigned, "signed_urls")).toBe(false);
        expect(provider().canIn(library(), "signed_urls")).toBe(true);
        expect(provider().capabilitiesOf(library().settings, new Set(["api_key", "token_key"])).has("signed_urls")).toBe(true);
        expect((await collect((await provider().read(unsigned, reserved.providerRef, "original")).stream)).toString()).toBe("the video");

        const url = new URL((await provider().signedReadUrl(library(), reserved.providerRef, "original", new Date(Date.now() + 60_000)))!);

        expect(url.searchParams.get("token")).toMatch(/^[A-Za-z0-9_-]{20,}$/);
        expect(Number(url.searchParams.get("expires"))).toBeGreaterThan(Date.now() / 1000);
    });

    it("tells a refusal of its pull zone from a file that is not there, and a passing failure from a lasting one", async () => {
        const reserved = await provider().reserve(library(), { uuid: "x", name: "Refused", mediaType: "video/mp4" });

        await provider().write(library(), reserved.providerRef, Readable.from([Buffer.from("v")]), 1, "video/mp4");

        try {
            fake.pullZoneStatus = 403;
            await expect(provider().read(library(), reserved.providerRef, "original")).rejects.toMatchObject({ status: 502, code: "provider_error" });
            fake.pullZoneStatus = 503;
            await expect(provider().read(library(), reserved.providerRef, "original")).rejects.toMatchObject({ status: 503, code: "provider_unavailable", retryAfterSeconds: 5 });
            fake.pullZoneStatus = 404;
            await expect(provider().read(library(), reserved.providerRef, "original")).rejects.toMatchObject({ status: 404 });
        } finally {
            fake.pullZoneStatus = null;
        }
    });

    it("aborts a read when no byte arrives for PROVIDER_IDLE_TIMEOUT_MS, and every call when the deadline of its job passes", async () => {
        const quick = new BunnyStreamProvider(testCalls({ PROVIDER_IDLE_TIMEOUT_MS: 300 }).calls);
        const reserved = await quick.reserve(library(), { uuid: "x", name: "Stalled", mediaType: "video/mp4" });

        await quick.write(library(), reserved.providerRef, Readable.from([Buffer.from("partial")]), 7, "video/mp4");

        try {
            fake.stallsPullZone = true;

            const started = Date.now();
            const content = await quick.read(library(), reserved.providerRef, "original");

            await expect(collect(content.stream)).rejects.toThrow(/no byte moved/);
            expect(Date.now() - started).toBeLessThan(5000);

            await expect(ProviderCallDeadline.within(200, async () => {
                const late = await quick.read(library(), reserved.providerRef, "original");

                return await collect(late.stream);
            })).rejects.toThrow();
        } finally {
            fake.stallsPullZone = false;
        }
    });

    it("tells which captions Bunny generated itself, by their language", async () => {
        const reserved = await provider().reserve(library(), { uuid: "x", name: "Captioned", mediaType: "video/mp4" });

        await provider().putAttachment(library(), reserved.providerRef, { kind: "caption", key: "en-auto", content: Buffer.from("WEBVTT\n"), mediaType: "text/vtt", language: "en", label: null });
        await provider().putAttachment(library(), reserved.providerRef, { kind: "caption", key: "es", content: Buffer.from("WEBVTT\n"), mediaType: "text/vtt", language: "es", label: null });

        const listed = (await provider().list(library(), null, 1000)).items.find((item) => item.providerRef === reserved.providerRef)!;

        expect(listed.attachments.map((one) => [one.key, one.language, one.origin]).sort()).toEqual([["en-auto", "en", "generated"], ["es", "es", "manual"]]);
    });

    it("says a video has arrived while Bunny prepares it, and that Bunny gave up on one", async () => {
        const reserved = await provider().reserve(library(), { uuid: "x", name: "States", mediaType: "video/mp4" });
        const video = fake.videos.get(reserved.providerRef)!;

        expect(await provider().stat(library(), reserved.providerRef)).toMatchObject({ ready: false, received: false, failed: false });
        video.status = 3;
        expect(await provider().stat(library(), reserved.providerRef)).toMatchObject({ ready: false, received: true, failed: false });
        video.status = 5;
        expect(await provider().stat(library(), reserved.providerRef)).toMatchObject({ ready: false, received: false, failed: true });
    });

    it("deletes a video", async () => {
        const reserved = await provider().reserve(library(), { uuid: "x", name: "To delete", mediaType: "video/mp4" });

        await provider().remove(library(), reserved.providerRef);
        await provider().remove(library(), reserved.providerRef);

        expect(await provider().stat(library(), reserved.providerRef)).toBeNull();
    });
});
