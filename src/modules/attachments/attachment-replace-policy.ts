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
 *
 * Whatever the policy, an order asked for (`fired_at`) before the write the
 * attachment holds is refused with `superseded`: orders may arrive in any
 * order, and the later one must win. The instant goes with the conditions, so
 * that a later write that lands between the decision and this one refuses it.
 */
export default class AttachmentReplacePolicy {
    /**
     * Decides what to do.
     *
     * @param current - The attachment stored now, if any.
     * @param replace - The policy of the order.
     * @param firedAt - When the order was asked for, when its job knows it.
     * @returns The conditions to write under, or the refusal.
     */
    public static decide(current: Pick<Attachment, "origin" | "sha256" | "firedAt"> | null, replace: ReplacePolicy, firedAt?: Date): ReplaceDecision {
        const when = firedAt ? { firedAt } : {};

        if (current?.firedAt && firedAt && current.firedAt > firedAt) return { write: false, reason: "superseded", message: "The attachment holds a write asked for after this order." };
        if (replace === "always") return { write: true, conditions: when };
        if (!current) return { write: true, conditions: { ifNoneMatch: "*", ...when } };
        if (replace === "never") return { write: false, reason: "exists", message: "The attachment already exists." };
        if (current.origin !== "generated") return { write: false, reason: "manual_exists", message: "A person wrote the attachment; it is not replaced." };

        return { write: true, conditions: current.sha256 ? { ifMatch: current.sha256, ...when } : when };
    }
}
