import type { Attachment } from "@prisma/client";
import type { ReplaceDecision } from "../../types/attachments/attachments.types";
import type { ReplacePolicy } from "../../types/orders/order.types";

/**
 * Turns the `replace` of `store_attachment` into a decision on the attachment
 * stored now, expressed as the write conditions of the API so that the check
 * and the write are one decision: if a person changes the attachment between
 * the two, the write is refused and the decision is made again.
 *
 * - `always` writes over whatever is there;
 * - `generated_only` writes when there is none or the one there was generated,
 *   and refuses with `manual_exists` when a person wrote it;
 * - `never` writes only when there is none, and refuses with `exists` otherwise.
 */
export default class AttachmentReplacePolicy {
    /**
     * Decides what to do.
     *
     * @param current - The attachment stored now, if any.
     * @param replace - The policy of the order.
     * @returns The conditions to write under, or the refusal.
     */
    public static decide(current: Pick<Attachment, "origin" | "sha256"> | null, replace: ReplacePolicy): ReplaceDecision {
        if (replace === "always") return { write: true, conditions: {} };
        if (!current) return { write: true, conditions: { ifNoneMatch: "*" } };
        if (replace === "never") return { write: false, reason: "exists", message: "The attachment already exists." };
        if (current.origin !== "generated") return { write: false, reason: "manual_exists", message: "A person wrote the attachment; it is not replaced." };

        return { write: true, conditions: current.sha256 ? { ifMatch: current.sha256 } : {} };
    }
}
