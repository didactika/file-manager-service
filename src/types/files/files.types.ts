import type { File, Library } from "@prisma/client";

/** A file row with its library. */
export type FileWithLibrary = File & { library: Library };

/** The part of a Fastify reply this code uses. */
export interface ReplyLike {
    status(code: number): ReplyLike;
}

/** Extras a client may ask for with a file. */
export type Include = "renditions" | "attachments";
