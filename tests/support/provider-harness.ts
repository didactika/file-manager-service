import { ConfigService } from "@nestjs/config";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { expect, it } from "vitest";
import { ProviderCallsService } from "../../src/modules/providers/core/provider-calls.service";
import type { PrismaService } from "../../src/database/prisma.service";
import type { StorageProvider } from "../../src/modules/providers/core/storage-provider";
import type { LibraryContext } from "../../src/types/providers/provider.types";

/**
 * The configuration a provider module reads, for tests that build modules alone.
 *
 * @param values - Values that differ from the defaults.
 * @returns The configuration.
 */
export function testConfig(values: Record<string, unknown> = {}): ConfigService {
    return new ConfigService({
        PROVIDER_MAX_ATTEMPTS: 2,
        PROVIDER_MAX_CONCURRENCY: 4,
        PROVIDER_TIMEOUT_MS: 10_000,
        LOCAL_STORAGE_ROOT: process.env.LOCAL_STORAGE_ROOT,
        ...values,
    });
}

/**
 * The service that runs provider calls, with a database that only collects the
 * rows it would write.
 *
 * @returns The service and the rows.
 */
export function testCalls(): { calls: ProviderCallsService; rows: unknown[] } {
    const rows: unknown[] = [];
    const prisma = { webserviceLog: { createMany: async ({ data }: { data: unknown[] }) => rows.push(...data) } } as unknown as PrismaService;

    return { calls: new ProviderCallsService(testConfig(), prisma), rows };
}

/** How a provider is exercised by the common suite. */
export interface ContractOptions {
    /** Builds the module and the library to use. */
    readonly setup: () => Promise<{ provider: StorageProvider; library: LibraryContext }>;
    /** Whether an address signed by the provider can be fetched from the tests. */
    readonly signedUrlsReachable?: boolean;
}

/**
 * The suite every provider of objects under keys passes: write, read, state,
 * signed addresses, direct uploads, attachments, listing and deletion.
 *
 * @param options - How to build the provider.
 */
export function objectStoreContract(options: ContractOptions): void {
    const content = Buffer.from(`example content ${randomUUID()}`);

    it("opens its library", async () => {
        const { provider, library } = await options.setup();

        await expect(provider.verifyLibrary(library)).resolves.toBeUndefined();
    });

    it("writes, reads, describes and deletes a file with its attachments", async () => {
        const { provider, library } = await options.setup();
        const uuid = randomUUID();
        const reserved = await provider.reserve(library, { uuid, name: "lesson.mp4", mediaType: "video/mp4" });

        expect(reserved.providerRef).toContain(`files/${uuid}/content`);

        await provider.write(library, reserved.providerRef, Readable.from([content]), content.length, "video/mp4");

        const state = await provider.stat(library, reserved.providerRef);

        expect(state).toMatchObject({ ready: true, sizeBytes: content.length });

        const read = await provider.read(library, reserved.providerRef, "original");
        const chunks: Buffer[] = [];

        for await (const chunk of read.stream) chunks.push(Buffer.from(chunk as Uint8Array));

        expect(Buffer.concat(chunks).equals(content)).toBe(true);

        const caption = Buffer.from("WEBVTT\n\n00:00.000 --> 00:01.000\nHello\n");
        const attachmentRef = await provider.putAttachment(library, reserved.providerRef, { kind: "caption", key: "en", content: caption, mediaType: "text/vtt", language: "en", label: "English" });

        expect((await provider.readAttachment(library, reserved.providerRef, attachmentRef)).equals(caption)).toBe(true);

        const listed = await collectList(provider, library);

        expect(listed).toContain(reserved.providerRef);
        expect(listed.some((key) => key.includes("/attachments/"))).toBe(false);

        await provider.removeMany(library, [reserved.providerRef]);

        expect(await provider.stat(library, reserved.providerRef)).toBeNull();
        await expect(provider.readAttachment(library, reserved.providerRef, attachmentRef)).rejects.toMatchObject({ status: 404 });
    });

    it("answers 404 for a file it does not have", async () => {
        const { provider, library } = await options.setup();

        await expect(provider.read(library, `files/${randomUUID()}/content`, "original")).rejects.toMatchObject({ status: 404 });
        expect(await provider.stat(library, `files/${randomUUID()}/content`)).toBeNull();
    });

    it("signs addresses that serve the content, when it can", async () => {
        const { provider, library } = await options.setup();

        if (!provider.can("signed_urls")) return;

        const reserved = await provider.reserve(library, { uuid: randomUUID(), name: "a.bin", mediaType: "application/octet-stream" });

        await provider.write(library, reserved.providerRef, Readable.from([content]), content.length, "application/octet-stream");

        const url = await provider.signedReadUrl(library, reserved.providerRef, "original", new Date(Date.now() + 300_000));

        expect(url).toMatch(/^https?:\/\//);

        if (options.signedUrlsReachable !== false && url) {
            const response = await fetch(url);

            expect(response.status).toBe(200);
            expect(Buffer.from(await response.arrayBuffer()).equals(content)).toBe(true);
        }

        await provider.remove(library, reserved.providerRef);
    });

    it("lets a client upload straight to it with the grant, when it can", async () => {
        const { provider, library } = await options.setup();

        if (!provider.can("direct_upload")) return;

        const object = { uuid: randomUUID(), name: "direct.mp4", mediaType: "video/mp4", sizeBytes: content.length };
        const reserved = await provider.reserve(library, object);
        const grant = await provider.uploadGrant(library, reserved.providerRef, object, new Date(Date.now() + 600_000));

        expect(grant.protocol).toBe("put");

        if (options.signedUrlsReachable !== false) {
            const response = await fetch(grant.url, { method: "PUT", headers: grant.headers, body: content });

            expect(response.status).toBeLessThan(300);
            expect(await provider.stat(library, reserved.providerRef)).toMatchObject({ ready: true, sizeBytes: content.length });
        }

        await provider.remove(library, reserved.providerRef);
    });
}

/**
 * Every key a provider lists, page after page.
 *
 * @param provider - The provider.
 * @param library - The library.
 * @returns The keys.
 */
async function collectList(provider: StorageProvider, library: LibraryContext): Promise<string[]> {
    const keys: string[] = [];
    let cursor: string | null = null;

    do {
        const page: Awaited<ReturnType<StorageProvider["list"]>> = await provider.list(library, cursor, 2);

        keys.push(...page.items.map((item) => item.providerRef));
        cursor = page.next;
    } while (cursor);

    return keys;
}
