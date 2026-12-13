/** The conditions of a write. */
export interface WriteConditions {
    /** The fingerprint the stored attachment must have. */
    readonly ifMatch?: string;
    /** `*`: the attachment must not exist. */
    readonly ifNoneMatch?: string;
}

/**
 * What an order does about the attachment stored now: write under the
 * conditions that make sure it is still the one the decision was made on, or
 * refuse and say why.
 */
export type ReplaceDecision =
    | { readonly write: true; readonly conditions: WriteConditions }
    | { readonly write: false; readonly reason: "manual_exists" | "exists"; readonly message: string };
