import { generateKeyPairSync, randomUUID } from "node:crypto";
import { PassThrough } from "node:stream";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AzureBlobProvider } from "../../src/modules/providers/azure/azure-blob.provider";
import { GcsProvider } from "../../src/modules/providers/gcs/gcs.provider";
import { S3Provider } from "../../src/modules/providers/s3/s3.provider";
import { testCalls } from "../support/provider-harness";
import { StallingStore } from "../support/stalling-store";
import type { StorageProvider } from "../../src/modules/providers/core/storage-provider";
import type { LibraryContext } from "../../src/types/providers/provider.types";

/** The settings of the calls: an attempt gives up after 300 ms, and a transfer after 300 ms without a byte. */
const QUICK = { PROVIDER_IDLE_TIMEOUT_MS: 300, PROVIDER_TIMEOUT_MS: 300, PROVIDER_MAX_ATTEMPTS: 1 };

/** The well-known key of the Azure storage emulator, public by design. */
const AZURITE_KEY = "Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==";

describe("the transfers of the providers built on a client library", () => {
    const store = new StallingStore();
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });

    beforeAll(async () => {
        await store.start();
    });

    afterAll(async () => {
        await store.stop();
    });

    const providers: Record<string, () => { provider: StorageProvider; library: LibraryContext }> = {
        S3: () => ({
            provider: new S3Provider(testCalls(QUICK).calls),
            library: { externalId: "stalled", settings: { region: "us-east-1", endpoint: store.base, force_path_style: true }, credentials: { access_key_id: "test-access-key", secret_access_key: "test-secret-key" } },
        }),
        "Google Cloud Storage": () => ({
            provider: new GcsProvider(testCalls(QUICK).calls),
            library: {
                externalId: "stalled",
                settings: { project_id: "test-project", api_endpoint: store.base, emulator: true },
                credentials: { service_account_json: JSON.stringify({ client_email: "tests@test-project.iam.example.org", private_key: privateKey, project_id: "test-project" }) },
            },
        }),
        "Azure Blob Storage": () => ({
            provider: new AzureBlobProvider(testCalls(QUICK).calls),
            library: { externalId: "stalled", settings: { endpoint: `${store.base}/devstoreaccount1` }, credentials: { account_name: "devstoreaccount1", account_key: AZURITE_KEY } },
        }),
    };

    /**
     * How long a promise takes to settle, and whether it failed.
     *
     * @param work - The work.
     * @returns The time and the error.
     */
    const timed = async (work: () => Promise<unknown>): Promise<{ ms: number; error: unknown }> => {
        const started = Date.now();
        const limit = new Promise((_, reject) => setTimeout(() => reject(new Error("still waiting after 8 s")), 8000));

        try {
            await Promise.race([work(), limit]);

            return { ms: Date.now() - started, error: null };
        } catch (error) {
            return { ms: Date.now() - started, error };
        }
    };

    for (const [name, build] of Object.entries(providers)) {
        it(`${name}: cuts a download whose provider stops sending bytes`, async () => {
            const { provider, library } = build();
            const content = await provider.read(library, `files/${randomUUID()}/content`, "original");
            const { ms, error } = await timed(async () => {
                for await (const chunk of content.stream) void chunk;
            });

            expect(String(error)).toMatch(/no byte moved for 300 ms/);
            expect(ms).toBeLessThan(3000);
            expect(content.stream.destroyed).toBe(true);
        });

        it(`${name}: cuts an upload whose bytes stop moving`, async () => {
            const { provider, library } = build();
            const body = new PassThrough();

            body.write(Buffer.alloc(16, 1));

            const { ms, error } = await timed(async () => await provider.write(library, `files/${randomUUID()}/content`, body, 100, "video/mp4"));

            expect(error).toBeTruthy();
            expect(String(error)).not.toMatch(/still waiting/);
            expect(ms).toBeLessThan(3000);
            expect(body.destroyed).toBe(true);
        });
    }

    for (const name of ["S3", "Azure Blob Storage"]) {
        it(`${name}: gives up a question the provider never answers after PROVIDER_TIMEOUT_MS`, async () => {
            const { provider, library } = providers[name]!();
            const { ms, error } = await timed(async () => await provider.stat(library, `files/${randomUUID()}/content`));

            expect(error).toMatchObject({ retryable: true });
            expect(ms).toBeLessThan(3000);
        });
    }
});
