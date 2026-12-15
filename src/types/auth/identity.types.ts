/** Every scope the API knows. */
export const SCOPES = [
    "files:read",
    "files:write",
    "files:delete",
    "attachments:write",
    "grants:create",
    "libraries:admin",
    "operations:read",
] as const;

/** One scope of the API. */
export type Scope = (typeof SCOPES)[number];

/** Who is calling, and what it may do. */
export interface Identity {
    /** The service key id, the subject of the token, or who sent the order. */
    readonly subject: string;
    /** How it proved who it is: a service key, a token, or an order taken from the bus. */
    readonly method: "key" | "token" | "order";
    readonly scopes: ReadonlySet<string>;
    /** The libraries it may see: `<provider>/<external id>` for one, `<provider>` for every library of a provider, or every one. */
    readonly libraries: "*" | ReadonlySet<string>;
}

/** One service key as the keys file declares it. */
export interface ServiceKeyEntry {
    readonly id: string;
    /** Argon2id fingerprint of the secret part of the key. */
    readonly hash: string;
    readonly scopes: readonly string[];
    /** `"*"`, or a list of `<provider>/<external id>` and `<provider>`. */
    readonly libraries: "*" | readonly string[];
    readonly expires_at?: string | null;
    readonly disabled?: boolean;
}
