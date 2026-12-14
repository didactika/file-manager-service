import type { File, Library } from "@prisma/client";

/** A file row with its library. */
export type FileWithLibrary = File & { library: Library };

/** The part of a Fastify reply this code uses. */
export interface ReplyLike {
    status(code: number): ReplyLike;
}

/** Extras a client may ask for with a file. */
export type Include = "renditions" | "attachments";

/** What a new file is recorded with, from `POST …/files` or from the form of `POST …/files/upload`. */
export interface NewFileFields {
    /** Its name. */
    readonly name: string;
    /** Its media type. */
    readonly media_type: string;
    /** Its size, when the client declared it. */
    readonly size_bytes?: number;
    /** Its folder, if any. */
    readonly folder?: string | null;
    /** Its languages, the main one first. */
    readonly languages: string[];
    /** Its metadata. */
    readonly metadata: Record<string, string>;
}
