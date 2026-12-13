import type { AccessGrant } from "@prisma/client";
import type { ObjectContent } from "../providers/provider.types";

/** What redeeming a grant gives: an address of the provider, or the content itself. */
export type Redemption = { kind: "redirect"; url: string } | { kind: "stream"; content: ObjectContent };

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
}

/** A grant just created, with the address that is never shown again. */
export interface IssuedGrant {
    readonly grant: AccessGrant;
    readonly url: string;
}
