import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { FakeVideo } from "./types/fake-bunny.types";
import BunnyTusSignature from "../../src/modules/providers/bunny/bunny-tus-signature";

/** The credentials the simulator accepts. Invented values. */
export const FAKE_BUNNY = {
    storagePassword: "storage-password-example",
    streamApiKey: "stream-api-key-example",
    streamReadOnlyKey: "stream-read-only-key-example",
    tokenKey: "token-key-example",
    libraryId: "100001",
    zone: "example-zone",
};

/**
 * A simulator of the parts of Bunny the modules use: the storage API and its
 * pull zone, the video API, its pull zone and the TUS upload endpoint, with
 * the same credentials, token signatures and answers. It runs on a free local
 * port for the time of a test file.
 */
export class FakeBunny {
    public readonly storage = new Map<string, Buffer>();

    public readonly videos = new Map<string, FakeVideo>();

    public readonly tusUploads: Record<string, string>[] = [];

    /** Whether the pull zones refuse whoever comes without a `Referer`, as a library that blocks direct access does. */
    public blocksDirectAccess = false;

    /** Videos the listing leaves out, as a listing paged by number over a changing list can. */
    public readonly hiddenFromListing = new Set<string>();

    /** A status every pull zone answers instead of the content, when set. */
    public pullZoneStatus: number | null = null;

    /** Files of the videos the pull zone does not serve though the API lists them, such as `play_240p.mp4`, with the status it answers. */
    public readonly brokenFiles = new Map<string, number>();

    /** A status the API answers when a single video is read, when set. */
    public videoReadStatus: number | null = null;

    /** Whether the pull zones send the headers and then nothing more. */
    public stallsPullZone = false;

    /** Every request, as `<method> <path>`, oldest first. */
    public readonly requests: string[] = [];

    private server: Server | null = null;

    private counter = 0;

    /** The base address, `http://127.0.0.1:<port>`. */
    public base = "";

    /**
     * Starts the simulator.
     *
     * @returns The base address.
     */
    public async start(): Promise<string> {
        this.server = createServer((request, response) => {
            void this.handle(request, response).catch(() => {
                response.writeHead(500, { "content-type": "application/json" });
                response.end(JSON.stringify({ Message: "The simulator failed." }));
            });
        });

        await new Promise<void>((resolve) => this.server!.listen(0, "127.0.0.1", resolve));

        this.base = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;

        return this.base;
    }

    /** Stops the simulator. */
    public async stop(): Promise<void> {
        this.server?.closeAllConnections();
        await new Promise<void>((resolve) => this.server?.close(() => resolve()));
    }

    /** Puts every switch back as it was. */
    public reset(): void {
        this.videos.clear();
        this.storage.clear();
        this.hiddenFromListing.clear();
        this.requests.length = 0;
        this.brokenFiles.clear();
        this.blocksDirectAccess = false;
        this.pullZoneStatus = null;
        this.videoReadStatus = null;
        this.stallsPullZone = false;
    }

    /**
     * Routes a request.
     *
     * @param request - The request.
     * @param response - The response.
     */
    private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
        const url = new URL(request.url ?? "/", this.base);
        const body = await FakeBunny.read(request);
        const path = decodeURIComponent(url.pathname);

        this.requests.push(`${request.method ?? "GET"} ${path}`);

        if (path.startsWith("/storage/")) return this.storageApi(request, response, path.slice("/storage/".length), body);
        if (path.startsWith("/storage-cdn/")) return this.pullZone(request, response, url, path.slice("/storage-cdn".length), (key) => this.storage.get(`${FAKE_BUNNY.zone}${key}`) ?? null);
        if (path.startsWith("/stream-api/library/")) return this.streamApi(request, response, url, path.slice("/stream-api/library/".length), body);
        if (path === "/tusupload") return this.tus(request, response);

        return this.pullZone(request, response, url, path, (key) => this.videoContent(key));
    }

    /**
     * The storage API: `/<zone>/<path>`.
     *
     * @param request - The request.
     * @param response - The response.
     * @param rest - The path after `/storage/`.
     * @param body - The body.
     */
    private storageApi(request: IncomingMessage, response: ServerResponse, rest: string, body: Buffer): void {
        if (request.headers.accesskey !== FAKE_BUNNY.storagePassword) return FakeBunny.send(response, 401, { Message: "Unauthorized" });

        const key = rest;

        if (request.method === "PUT") {
            this.storage.set(key, body);

            return FakeBunny.send(response, 201, { HttpCode: 201, Message: "File uploaded." });
        }

        if (request.method === "DELETE") {
            const existed = [...this.storage.keys()].filter((one) => one === key || one.startsWith(key.endsWith("/") ? key : `${key}/`));

            existed.forEach((one) => this.storage.delete(one));

            return FakeBunny.send(response, existed.length > 0 ? 200 : 404, {});
        }

        if (key.endsWith("/")) {
            const entries = new Map<string, { ObjectName: string; Path: string; IsDirectory: boolean; Length: number; Checksum: string | null }>();

            for (const [stored, content] of this.storage) {
                if (!stored.startsWith(key)) continue;

                const rest = stored.slice(key.length);
                const name = rest.split("/")[0]!;
                const directory = rest.includes("/");

                entries.set(name, { ObjectName: name, Path: `/${key}`, IsDirectory: directory, Length: directory ? 0 : content.length, Checksum: directory ? null : createHash("sha256").update(content).digest("hex").toUpperCase() });
            }

            if (entries.size === 0 && key.split("/").filter(Boolean).length > 1) return FakeBunny.send(response, 404, { Message: "Not found" });

            return FakeBunny.send(response, 200, [...entries.values()]);
        }

        const content = this.storage.get(key);

        if (!content) return FakeBunny.send(response, 404, { Message: "Not found" });

        FakeBunny.content(request, response, content, "application/octet-stream");
    }

    /**
     * The video API: `/library/<id>/videos…`.
     *
     * @param request - The request.
     * @param response - The response.
     * @param url - The address.
     * @param rest - The path after `/library/`.
     * @param body - The body.
     */
    private streamApi(request: IncomingMessage, response: ServerResponse, url: URL, rest: string, body: Buffer): void {
        if (request.headers.accesskey !== FAKE_BUNNY.streamApiKey) return FakeBunny.send(response, 401, { Message: "Unauthorized" });

        const [library, collection, guid, part, language] = rest.split("/");

        if (library !== FAKE_BUNNY.libraryId || collection !== "videos") return FakeBunny.send(response, 404, {});

        if (!guid) {
            if (request.method === "POST") {
                const created: FakeVideo = { guid: `00000000-0000-4000-8000-${String(++this.counter).padStart(12, "0")}`, title: (JSON.parse(body.toString()) as { title: string }).title, status: 0, length: 0, storageSize: 0, availableResolutions: "", hasMP4Fallback: false, captions: new Map(), content: null };

                this.videos.set(created.guid, created);

                return FakeBunny.send(response, 200, FakeBunny.describe(created));
            }

            const page = Number(url.searchParams.get("page") ?? "1");
            const size = Number(url.searchParams.get("itemsPerPage") ?? "100");
            const all = [...this.videos.values()];

            const listed = all.filter((one) => !this.hiddenFromListing.has(one.guid));

            return FakeBunny.send(response, 200, { totalItems: listed.length, currentPage: page, itemsPerPage: size, items: listed.slice((page - 1) * size, page * size).map((one) => FakeBunny.describe(one)) });
        }

        const video = this.videos.get(guid);

        if (!video) return FakeBunny.send(response, 404, { Message: "Video not found" });

        if (!part) {
            if (request.method === "GET" && this.videoReadStatus !== null) return FakeBunny.send(response, this.videoReadStatus, {});
            if (request.method === "GET") return FakeBunny.send(response, 200, FakeBunny.describe(video));
            if (request.method === "DELETE") {
                this.videos.delete(guid);

                return FakeBunny.send(response, 200, { success: true });
            }

            if (request.method === "PUT") {
                FakeBunny.finish(video, body);

                return FakeBunny.send(response, 200, { success: true });
            }
        }

        if (part === "fetch" && request.method === "POST") {
            FakeBunny.finish(video, Buffer.from(`fetched from ${(JSON.parse(body.toString()) as { url: string }).url}`));

            return FakeBunny.send(response, 200, { success: true });
        }

        if (part === "captions" && language) {
            if (request.method === "POST") {
                const caption = JSON.parse(body.toString()) as { label: string; captionsFile: string };

                video.captions.set(language, { label: caption.label, content: Buffer.from(caption.captionsFile, "base64") });

                return FakeBunny.send(response, 200, { success: true });
            }

            if (request.method === "DELETE") {
                const existed = video.captions.delete(language);

                return FakeBunny.send(response, existed ? 200 : 404, {});
            }
        }

        return FakeBunny.send(response, 405, {});
    }

    /**
     * The TUS endpoint: checks the signature of the upload grant.
     *
     * @param request - The request.
     * @param response - The response.
     */
    private tus(request: IncomingMessage, response: ServerResponse): void {
        const headers = { signature: String(request.headers.authorizationsignature), expire: String(request.headers.authorizationexpire), video: String(request.headers.videoid), library: String(request.headers.libraryid) };
        const expected = BunnyTusSignature.sign(headers.library, FAKE_BUNNY.streamApiKey, Number(headers.expire), headers.video);

        this.tusUploads.push(headers);

        if (expected !== headers.signature || Number(headers.expire) * 1000 < Date.now()) return FakeBunny.send(response, 401, {});

        response.writeHead(201, { location: `${this.base}/tusupload/${headers.video}` });
        response.end();
    }

    /**
     * A pull zone with token authentication, which may refuse direct access.
     *
     * @param request - The request.
     * @param response - The response.
     * @param url - The address.
     * @param path - The path inside the zone.
     * @param lookup - Finds the content of a path.
     */
    private pullZone(request: IncomingMessage, response: ServerResponse, url: URL, path: string, lookup: (path: string) => Buffer | null): void {
        if (this.blocksDirectAccess && !request.headers.referer) return FakeBunny.send(response, 403, {});
        if (this.pullZoneStatus !== null) return FakeBunny.send(response, this.pullZoneStatus, {});

        const broken = this.brokenFiles.get(path.split("/").at(-1) ?? "");

        if (broken !== undefined) return FakeBunny.send(response, broken, {});

        const token = url.searchParams.get("token");
        const expires = url.searchParams.get("expires");

        if (token) {
            const expected = createHash("sha256").update(`${FAKE_BUNNY.tokenKey}${path}${expires}`).digest("base64url");

            if (expected !== token || Number(expires) * 1000 < Date.now()) return FakeBunny.send(response, 403, {});
        }

        const content = lookup(path);

        if (!content) return FakeBunny.send(response, 404, {});

        if (this.stallsPullZone) {
            response.writeHead(200, { "content-length": String(content.length + 1), "content-type": "video/mp4" });
            response.write(content);

            return;
        }

        FakeBunny.content(request, response, content, "video/mp4");
    }

    /**
     * Sends a content as Bunny does: whole, or the one range of bytes `Range`
     * asks for (`206`), or `416` when that range is outside it.
     *
     * @param request - The request.
     * @param response - The response.
     * @param content - The content.
     * @param type - Its media type.
     */
    private static content(request: IncomingMessage, response: ServerResponse, content: Buffer, type: string): void {
        const match = /^bytes=(\d*)-(\d*)$/.exec(String(request.headers.range ?? ""));

        if (!match || (match[1] === "" && match[2] === "")) {
            response.writeHead(200, { "content-length": String(content.length), "content-type": type });
            response.end(content);

            return;
        }

        const start = match[1] === "" ? Math.max(0, content.length - Number(match[2])) : Number(match[1]);
        const end = match[1] === "" || match[2] === "" ? content.length - 1 : Math.min(Number(match[2]), content.length - 1);

        if (start >= content.length) {
            response.writeHead(416, { "content-range": `bytes */${content.length}` });
            response.end();

            return;
        }

        response.writeHead(206, { "content-length": String(end - start + 1), "content-range": `bytes ${start}-${end}/${content.length}`, "content-type": type });
        response.end(content.subarray(start, end + 1));
    }

    /**
     * What the pull zone of the videos serves at a path.
     *
     * @param path - `/<guid>/<rendition or caption>`.
     * @returns The content.
     */
    private videoContent(path: string): Buffer | null {
        const [, guid, ...rest] = path.split("/");
        const video = this.videos.get(guid ?? "");
        const name = rest.join("/");

        if (!video?.content) return null;
        if (name === "original" || /^play_\d+p\.mp4$/.test(name)) return video.content;
        if (name.startsWith("captions/") && name.endsWith(".vtt")) return video.captions.get(name.slice("captions/".length, -4))?.content ?? null;

        return null;
    }

    /**
     * Marks a video as encoded.
     *
     * @param video - The video.
     * @param content - Its content.
     */
    private static finish(video: FakeVideo, content: Buffer): void {
        video.content = content;
        video.status = 4;
        video.storageSize = content.length;
        video.length = 12.5;
        video.availableResolutions = "240p,360p";
        video.hasMP4Fallback = true;
    }

    /**
     * A video as the API answers it.
     *
     * @param video - The video.
     * @returns The answer.
     */
    private static describe(video: FakeVideo): Record<string, unknown> {
        return {
            guid: video.guid,
            title: video.title,
            status: video.status,
            length: video.length,
            storageSize: video.storageSize,
            availableResolutions: video.availableResolutions,
            hasMP4Fallback: video.hasMP4Fallback,
            captions: [...video.captions.entries()].map(([srclang, caption]) => ({ srclang, label: caption.label })),
        };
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
