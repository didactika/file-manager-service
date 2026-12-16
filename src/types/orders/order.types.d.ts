import type { z } from "zod";
import type { IssueReadGrantOrderSchema, OrderAttachmentSchema, ReadAttachmentOrderSchema, ReplacePolicySchema, RevokeReadGrantOrderSchema, StoreAttachmentOrderSchema } from "../../modules/orders/order.schemas";
import type { OrderRequestBody } from "../events/event.types";

/** The order `issue_read_grant`, as validated. */
export type IssueReadGrantOrder = z.infer<typeof IssueReadGrantOrderSchema>;

/** The order `revoke_read_grant`, as validated: its grants as one list of `uuid`s. */
export type RevokeReadGrantOrder = z.output<typeof RevokeReadGrantOrderSchema>;

/** The order `store_attachment`, as validated. */
export type StoreAttachmentOrder = z.infer<typeof StoreAttachmentOrderSchema>;

/** The order `read_attachment`, as validated. */
export type ReadAttachmentOrder = z.infer<typeof ReadAttachmentOrderSchema>;

/** The attachment of `store_attachment`, as validated. */
export type OrderAttachment = z.infer<typeof OrderAttachmentSchema>;

/** What `store_attachment` does when the attachment is already there. */
export type ReplacePolicy = z.infer<typeof ReplacePolicySchema>;

/** The orders the service takes, by name; the type of each is `<EVENT_NAMESPACE>.<name>`. */
export type OrderName = "issue_read_grant" | "store_attachment" | "read_attachment" | "revoke_read_grant";

/** Who sent an order and what it asked under, kept with its job. */
export interface OrderOrigin {
    /** The `uuid` of the order message: one job, and one answer, per order. */
    readonly orderUuid: string;
    readonly request: OrderRequestBody;
    /** The `EVENT_NAMESPACE` of the requester. */
    readonly requester: string;
    /** The name of the key that signed the order, when its signature was checked. */
    readonly signer: string | null;
}

/** What an attachment written for an order adds to its `attachment_stored`. */
export interface OrderReceipt {
    /** The `uuid` of the order message, kept as answered with the write. */
    readonly orderUuid: string;
    readonly request: OrderRequestBody;
    readonly requester: string;
    /** The `uuid` of the answer, the same however often the order is run. */
    readonly answerUuid: string;
}

/** The libraries the orders of each requester reach: `*` for every one, or `<provider>` and `<provider>/<external id>`. */
export type RequesterLibraries = ReadonlyMap<string, "*" | ReadonlySet<string>>;
