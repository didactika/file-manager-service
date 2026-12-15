import { PassThrough, type Readable } from "node:stream";
import type { MultipartFailure, MultipartHandlers, MultipartLimits } from "../../types/http/multipart.types";

const CRLF = Buffer.from("\r\n");
const HEADERS_END = Buffer.from("\r\n\r\n");

/** Why a body could not be read. */
export class MultipartError extends Error {
    /**
     * @param failure - What went wrong.
     */
    public constructor(public readonly failure: MultipartFailure) {
        super(failure);
        this.name = "MultipartError";
    }
}

/**
 * Reads a `multipart/form-data` body as it arrives. Plain fields are handed
 * over whole; a file is handed over as a stream that the handler reads while
 * the reader writes into it, waiting when the handler is slower. Nothing is
 * kept on disk, and at most one chunk of a file is held in memory.
 */
export class MultipartReader {
    private buffer: Buffer = Buffer.from(CRLF);

    private state: "preamble" | "boundary" | "headers" | "field" | "file" | "done" = "preamble";

    private readonly delimiter: Buffer;

    private field: { name: string; chunks: Buffer[]; bytes: number } | null = null;

    private file: { stream: PassThrough; handled: Promise<void>; finished: boolean; failure: unknown; bytes: number } | null = null;

    /**
     * @param boundary - The boundary of the body.
     * @param limits - The limits of the body.
     */
    public constructor(boundary: string, private readonly limits: MultipartLimits) {
        this.delimiter = Buffer.from(`\r\n--${boundary}`);
    }

    /**
     * The boundary of a `Content-Type` header.
     *
     * @param contentType - The header.
     * @returns The boundary, or null when it is not a multipart body.
     */
    public static boundaryOf(contentType: string | undefined): string | null {
        if (!contentType || !/^multipart\/form-data/i.test(contentType)) return null;

        const match = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);

        return match ? (match[1] ?? match[2] ?? null) : null;
    }

    /**
     * Reads the whole body.
     *
     * @param body - The body.
     * @param handlers - What to do with each part.
     * @returns Resolves when the body has been read and every file handled.
     * @throws MultipartError when the body is malformed or too large; whatever a handler throws.
     */
    public async read(body: Readable, handlers: MultipartHandlers): Promise<void> {
        try {
            for await (const chunk of body) {
                this.buffer = this.buffer.length === 0 ? (chunk as Buffer) : Buffer.concat([this.buffer, chunk as Buffer]);
                await this.consume(handlers);

                if (this.state === "done") break;
            }

            if (this.state !== "done") throw new MultipartError("malformed");
        } catch (error) {
            this.file?.stream.destroy(error instanceof Error ? error : new Error(String(error)));
            await this.file?.handled.catch(() => undefined);
            body.resume();

            throw error;
        }
    }

    /**
     * Moves through the buffer as far as it can.
     *
     * @param handlers - What to do with each part.
     */
    private async consume(handlers: MultipartHandlers): Promise<void> {
        for (;;) {
            if (this.state === "preamble") {
                const at = this.buffer.indexOf(this.delimiter);

                if (at < 0) {
                    this.keepTail();

                    return;
                }

                this.buffer = this.buffer.subarray(at + this.delimiter.length);
                this.state = "boundary";
            } else if (this.state === "boundary") {
                const end = this.buffer.indexOf(CRLF);

                if (this.buffer.subarray(0, 2).toString() === "--") {
                    this.state = "done";

                    return;
                }

                if (end < 0) {
                    if (this.buffer.length > 1024) throw new MultipartError("malformed");

                    return;
                }

                this.buffer = this.buffer.subarray(end + CRLF.length);
                this.state = "headers";
            } else if (this.state === "headers") {
                const end = this.buffer.indexOf(HEADERS_END);

                if (end < 0) {
                    if (this.buffer.length > this.limits.headerBytes) throw new MultipartError("malformed");

                    return;
                }

                const headers = this.buffer.subarray(0, end).toString("utf8");

                this.buffer = this.buffer.subarray(end + HEADERS_END.length);
                this.startPart(headers, handlers);
            } else if (this.state === "field" || this.state === "file") {
                const at = this.buffer.indexOf(this.delimiter);
                const safe = at >= 0 ? at : Math.max(0, this.buffer.length - this.delimiter.length + 1);
                const data = this.buffer.subarray(0, safe);

                this.buffer = this.buffer.subarray(at >= 0 ? at + this.delimiter.length : safe);

                if (data.length > 0) await this.take(data);

                if (at < 0) return;

                await this.endPart(handlers);
                this.state = "boundary";
            } else {
                return;
            }
        }
    }

    /**
     * Starts a part from its headers.
     *
     * @param headers - The headers of the part.
     * @param handlers - What to do with each part.
     */
    private startPart(headers: string, handlers: MultipartHandlers): void {
        const lines = headers.split("\r\n");
        const disposition = lines.find((line) => /^content-disposition:/i.test(line)) ?? "";
        const type = lines.find((line) => /^content-type:/i.test(line));
        const name = MultipartReader.parameter(disposition, "name");
        const filename = MultipartReader.parameter(disposition, "filename");

        if (name === null) throw new MultipartError("malformed");

        if (filename === null) {
            this.field = { name, chunks: [], bytes: 0 };
            this.state = "field";

            return;
        }

        const stream = new PassThrough();
        const file: NonNullable<MultipartReader["file"]> = { stream, handled: Promise.resolve(), finished: false, failure: null, bytes: 0 };

        file.handled = handlers
            .onFile({ field: name, filename, mediaType: type ? type.slice(type.indexOf(":") + 1).trim() : "application/octet-stream", stream })
            .then(() => {
                file.finished = true;
            }, (error: unknown) => {
                file.finished = true;
                file.failure = error ?? new Error("The file could not be handled");
            });
        this.file = file;
        this.state = "file";
    }

    /**
     * Passes data of the current part on.
     *
     * @param data - The data.
     */
    private async take(data: Buffer): Promise<void> {
        if (this.field) {
            this.field.bytes += data.length;

            if (this.field.bytes > this.limits.fieldBytes) throw new MultipartError("field_too_large");

            this.field.chunks.push(data);

            return;
        }

        const file = this.file!;

        file.bytes += data.length;

        if (file.bytes > this.limits.fileBytes) throw new MultipartError("file_too_large");
        if (file.failure) throw file.failure;
        if (file.finished) return;

        if (!file.stream.write(data)) {
            await Promise.race([new Promise<void>((resolve) => file.stream.once("drain", () => resolve())), file.handled]);

            if (file.failure) throw file.failure;
        }
    }

    /**
     * Ends the current part.
     *
     * @param handlers - What to do with each part.
     */
    private async endPart(handlers: MultipartHandlers): Promise<void> {
        if (this.field) {
            handlers.onField(this.field.name, Buffer.concat(this.field.chunks).toString("utf8"));
            this.field = null;

            return;
        }

        const file = this.file!;

        file.stream.end();
        await file.handled;
        this.file = null;

        if (file.failure) throw file.failure;
    }

    /** Keeps only what may still hold the start of a delimiter. */
    private keepTail(): void {
        const keep = this.delimiter.length - 1;

        if (this.buffer.length > keep) this.buffer = this.buffer.subarray(this.buffer.length - keep);
    }

    /**
     * A parameter of a `Content-Disposition` header.
     *
     * @param header - The header.
     * @param name - The parameter.
     * @returns Its value, or null when it is not there.
     */
    private static parameter(header: string, name: string): string | null {
        const match = new RegExp(`;\\s*${name}=(?:"((?:[^"\\\\]|\\\\.)*)"|([^;]*))`, "i").exec(header);

        if (!match) return null;

        return (match[1] ?? match[2] ?? "").replace(/\\(.)/g, "$1").trim();
    }
}
