import type { EventEmitter } from "node:events";
import type { ObjectContent } from "../providers/provider.types";

/** Where a grant is: it works, or it no longer does and why. Computed from its columns and the database clock. */
export type GrantStatus = "active" | "revoked" | "expired" | "exhausted";

/** A grant as the service reads it, with its status. */
export interface GrantSheet {
    readonly id: bigint;
    readonly uuid: string;
    readonly fileId: bigint;
    readonly rendition: string;
    readonly expiresAt: Date;
    readonly maxUses: number | null;
    readonly uses: number;
    readonly revokedAt: Date | null;
    readonly createdAt: Date;
    readonly status: GrantStatus;
}

/** What redeeming a grant gives: an address of the provider, or the content itself with the grant it is read under. */
export type Redemption =
    | { kind: "redirect"; url: string }
    | { kind: "stream"; content: ObjectContent; grant: { readonly id: bigint; readonly msUntilExpiry: number } };

/** What a grant that works gives, as `HEAD` tells it without using the grant. */
export interface GrantInspection {
    /** The media type of the content, as the file declares it. */
    readonly mediaType: string;
    /** Its size, when the grant reads the original and its size is known. */
    readonly sizeBytes: number | null;
    /** Whether the service streams the content itself, and so serves ranges, instead of redirecting to the provider. */
    readonly streamed: boolean;
}

/** What a grant is asked for, once the file and its rendition were checked. */
export interface GrantIssue {
    /** The key of the rendition it reads. */
    readonly rendition: string;
    /** How long it works; capped at `READ_GRANT_MAX_SECONDS`, which is also the default. */
    readonly expiresInSeconds?: number | null;
    /** How many times it may be redeemed; no limit when null. */
    readonly maxUses?: number | null;
    /** The `uuid` of the grant; a new one when omitted. */
    readonly uuid?: string;
    /** The `EVENT_NAMESPACE` of the service whose order asked for it; none for the API. */
    readonly requester?: string | null;
}

/** What revoking the grants of a requester did: the grants revoked, with when they were first revoked, and those it may not revoke or that do not exist. */
export interface GrantRevocation {
    readonly revoked: readonly { readonly uuid: string; readonly revokedAt: Date }[];
    readonly notFound: readonly string[];
}

/** A grant a requester asked to revoke, with the library of its file. */
export interface OwnedGrantRow {
    readonly id: bigint;
    readonly uuid: string;
    readonly provider: string;
    readonly externalId: string;
}

/** A grant just created, with the address that is never shown again. */
export interface IssuedGrant {
    readonly grant: GrantSheet;
    readonly url: string;
}

/** The connection a streamed read goes out on: it says when the client went away. */
export type ClientConnection = Pick<EventEmitter, "once" | "off">;
