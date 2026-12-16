import type { ClientConnection } from "../grants/grants.types";

/** The part of a Fastify reply this code uses. */
export interface ReplyLike {
    status(code: number): ReplyLike;
    header(name: string, value: string): ReplyLike;
    send(body: unknown): void;
    /** The response of Node under the reply, which says when the client went away. */
    readonly raw?: ClientConnection;
}

/** The part of a request the check of its input reads. */
export interface InputRequest {
    readonly params?: unknown;
    readonly query?: unknown;
    readonly body?: unknown;
    readonly headers: Readonly<Record<string, string | string[] | undefined>>;
}
