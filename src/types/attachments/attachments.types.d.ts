/** The conditions of a write. */
export interface WriteConditions {
    /** `If-Match`: `*` for an attachment that exists, or the fingerprints, as entity tags, one of which it must have. */
    readonly ifMatch?: string;
    /** `If-None-Match`: `*` for an attachment that does not exist, or the fingerprints, as entity tags, it must not have. */
    readonly ifNoneMatch?: string;
    /** When the write was asked for: the attachment stored must not hold a write asked for later. */
    readonly firedAt?: Date;
}

/**
 * What an order does about the attachment stored now: write under the
 * conditions that make sure it is still the one the decision was made on, or
 * refuse and say why.
 */
export type ReplaceDecision =
    | { readonly write: true; readonly conditions: WriteConditions }
    | { readonly write: false; readonly reason: "manual_exists" | "exists" | "superseded"; readonly message: string };

/**
 * How the order `read_attachment` names the attachment it reads: its kind and
 * either its key or its language, of one origin when the order says which.
 */
export interface NamedAttachment {
    readonly kind: string;
    /** The exact attachment of that kind. */
    readonly key?: string;
    /** A BCP 47 tag: the attachment in that language, or else in one with the same primary subtag. */
    readonly language?: string;
    /** When given, only an attachment of this origin matches. */
    readonly origin?: "manual" | "generated";
}
