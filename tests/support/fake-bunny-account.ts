import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { FAKE_BUNNY } from "./fake-bunny";
import type { SimulatedVideoLibrary } from "./types/fake-bunny-account.types";

/** The account key the simulated account accepts. Invented value. */
export const FAKE_ACCOUNT_KEY = "account-key-example";

/**
 * A simulator of the account API of Bunny: it creates and lists video
 * libraries and creates storage zones, with the keys and passwords the
 * simulator of the libraries accepts. Video libraries get ids from
 * `FAKE_BUNNY.libraryId` up, so the first one answers as the simulated library.
 */
export class FakeBunnyAccount {
    public readonly videoLibraries: SimulatedVideoLibrary[] = [];

    public readonly zones = new Set<string>();

    private server: Server | null = null;

    /** The base address, `http://127.0.0.1:<port>`. */
    public base = "";

    /**
     * Starts the simulator.
     *
     * @returns The base address.
     */
    public async start(): Promise<string> {
        this.server = createServer((request, response) => {
            void this.handle(request, response).catch((error: unknown) => {
                response.statusCode = 500;
                response.end(String(error));
            });
        });

        await new Promise<void>((resolve) => this.server!.listen(0, "127.0.0.1", resolve));

        this.base = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;

        return this.base;
    }

    /** Stops the simulator. */
    public async stop(): Promise<void> {
        await new Promise<void>((resolve) => this.server?.close(() => resolve()));
    }

    /** Forgets every library and zone. */
    public clear(): void {
        this.videoLibraries.length = 0;
        this.zones.clear();
    }

    /**
     * Adds a video library to the account.
     *
     * @param name - Its name.
     * @returns The library.
     */
    public addVideoLibrary(name: string): SimulatedVideoLibrary {
        const created = { Id: Number(FAKE_BUNNY.libraryId) + this.videoLibraries.length, Name: name, ApiKey: FAKE_BUNNY.streamApiKey, ReadOnlyApiKey: FAKE_BUNNY.streamReadOnlyKey, WebhookUrl: null, PullZoneId: 7, StorageZoneId: 9 };

        this.videoLibraries.push(created);

        return created;
    }

    /**
     * The address Bunny would send the notices of a video library to.
     *
     * @param id - The id of the library.
     * @returns The address, or null when none was set.
     */
    public webhookOf(id: string): string | null {
        return this.videoLibraries.find((library) => String(library.Id) === id)?.WebhookUrl ?? null;
    }

    /**
     * Answers a request.
     *
     * @param request - The request.
     * @param response - The response.
     */
    private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
        const url = new URL(request.url ?? "/", this.base);
        const body = await FakeBunnyAccount.read(request);
        const path = url.pathname;

        if (request.headers.accesskey !== FAKE_ACCOUNT_KEY) return FakeBunnyAccount.send(response, 401, { Message: "Unauthorized" });

        if (path === "/videolibrary" && request.method === "POST") {
            const name = (JSON.parse(body.toString()) as { name: string }).name;

            if (this.videoLibraries.some((one) => one.Name === name)) return FakeBunnyAccount.send(response, 400, { Message: "Name taken" });

            return FakeBunnyAccount.send(response, 201, this.addVideoLibrary(name));
        }

        if (path === "/videolibrary" && request.method === "GET") {
            const page = Number(url.searchParams.get("page") ?? "1");
            const size = Number(url.searchParams.get("perPage") ?? "1000");
            const items = this.videoLibraries.slice((page - 1) * size, page * size);

            return FakeBunnyAccount.send(response, 200, { Items: items, CurrentPage: page, TotalItems: this.videoLibraries.length, HasMoreItems: page * size < this.videoLibraries.length });
        }

        const one = /^\/videolibrary\/(\d+)$/.exec(path);

        if (one && request.method === "GET") {
            const found = this.videoLibraries.find((library) => String(library.Id) === one[1]);

            return found ? FakeBunnyAccount.send(response, 200, found) : FakeBunnyAccount.send(response, 404, { Message: "Not found" });
        }

        if (one && request.method === "POST") {
            const found = this.videoLibraries.find((library) => String(library.Id) === one[1]);

            if (!found) return FakeBunnyAccount.send(response, 404, { Message: "Not found" });

            found.WebhookUrl = (JSON.parse(body.toString()) as { WebhookUrl?: string | null }).WebhookUrl ?? null;

            return FakeBunnyAccount.send(response, 200, found);
        }

        if (path === "/storagezone" && request.method === "POST") {
            const name = (JSON.parse(body.toString()) as { Name: string }).Name;

            if (this.zones.has(name)) return FakeBunnyAccount.send(response, 400, { Message: "Name taken" });

            this.zones.add(name);

            return FakeBunnyAccount.send(response, 201, { Id: 9000 + this.zones.size, Name: name, Password: FAKE_BUNNY.storagePassword, StorageHostname: "storage.example.org" });
        }

        if (/^\/storagezone\/\d+$/.test(path) && request.method === "GET") return FakeBunnyAccount.send(response, 200, { Id: 9, Name: "example-videos", PullZones: [{ Id: 7, Name: "vz-example" }] });

        return FakeBunnyAccount.send(response, 404, {});
    }

    /**
     * Reads a body.
     *
     * @param request - The request.
     * @returns The body.
     */
    private static async read(request: IncomingMessage): Promise<Buffer> {
        const chunks: Buffer[] = [];

        for await (const chunk of request) chunks.push(chunk as Buffer);

        return Buffer.concat(chunks);
    }

    /**
     * Sends JSON.
     *
     * @param response - The response.
     * @param status - The status.
     * @param body - The body.
     */
    private static send(response: ServerResponse, status: number, body: unknown): void {
        response.writeHead(status, { "content-type": "application/json" });
        response.end(JSON.stringify(body));
    }
}
