import type { Readable } from "node:stream";
import type { FileWithLibrary } from "../files/files.types";
import type { OpenLibrary } from "../libraries/library-resolver.types";

/** The part of a Fastify request an upload reads: the body is streamed from `raw`. */
export interface StreamRequest {
    body?: unknown;
    raw: Readable;
}

/** A file created for an upload through the service, with its open library. */
export interface CreatedForUpload {
    /** The open library of the file. */
    readonly library: OpenLibrary;
    /** The file, pending its content. */
    readonly file: FileWithLibrary;
}
