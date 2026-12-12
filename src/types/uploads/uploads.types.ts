import type { Readable } from "node:stream";

/** The part of a Fastify request an upload reads: the body is streamed from `raw`. */
export interface StreamRequest {
    body?: unknown;
    raw: Readable;
}
