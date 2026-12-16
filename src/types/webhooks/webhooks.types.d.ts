/** The part of a Fastify request a webhook reads: the raw body is kept to verify its signature. */
export interface RawRequest {
    headers: Record<string, string | string[] | undefined>;
    rawBody?: Buffer;
    body?: unknown;
    /** The address the notice came from, as the server sees it (behind `TRUST_PROXY`, the client's). */
    ip?: string;
}
