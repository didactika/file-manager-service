import { createServer, type Server } from "node:http";
import type { AddressInfo, Socket } from "node:net";

/**
 * A store that stops answering half way, in the three ways a provider stalls:
 * a download sends its headers and a few bytes and then nothing; an upload is
 * never answered; a question about an object (a `HEAD`) is never answered.
 * Questions the Google Cloud Storage client asks before it downloads are
 * answered, so that it reaches the download. Speaks just enough of S3, Google
 * Cloud Storage and Azure Blob Storage for their client libraries to reach
 * each stall.
 */
export class StallingStore {
    /** The address of the store, once started. */
    public base = "";

    private server: Server | null = null;

    private readonly sockets = new Set<Socket>();

    /**
     * Starts the store on a free port.
     *
     * @returns The address of the store.
     */
    public async start(): Promise<string> {
        this.server = createServer((request, response) => {
            const url = request.url ?? "/";

            if (request.method === "HEAD" || request.method === "PUT" || request.method === "POST") return;

            if (request.method === "GET" && /\/storage\/v1\/b\/[^/]+\/o\/[^?]+$/.test(url.split("?")[0]!) && !url.includes("alt=media")) {
                response.writeHead(200, { "content-type": "application/json" });
                response.end(JSON.stringify({ name: "files/stalled/content", bucket: "stalled", size: "1000", contentType: "video/mp4" }));

                return;
            }

            response.writeHead(200, { "content-type": "video/mp4", "content-length": "1000", "last-modified": new Date(0).toUTCString(), etag: "\"0x1\"", "x-ms-blob-type": "BlockBlob" });
            response.write(Buffer.alloc(10, 1));
        });
        this.server.on("connection", (socket) => {
            this.sockets.add(socket);
            socket.on("close", () => this.sockets.delete(socket));
        });

        await new Promise<void>((resolve) => this.server!.listen(0, "127.0.0.1", resolve));
        this.base = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;

        return this.base;
    }

    /**
     * Stops the store, closing every connection left.
     *
     * @returns Resolves once it is stopped.
     */
    public async stop(): Promise<void> {
        for (const socket of this.sockets) socket.destroy();

        await new Promise<void>((resolve) => (this.server ? this.server.close(() => resolve()) : resolve()));
    }
}
