import { z } from "zod";
import { AttachmentName, AttachmentWriteSchema } from "../api/api.schemas";

/** The envelope every message carries. */
const EnvelopeSchema = z.object({
    uuid: z.uuid(),
    fired_at: z.iso.datetime({ offset: true }),
});

/** The request of an order: the identifier the requester chose, and its own reference. */
export const OrderRequestSchema = z.object({
    uuid: z.uuid(),
    reference: z.string().max(200).nullable().optional(),
});

/** The `EVENT_NAMESPACE` of the service that sends an order. */
export const RequesterSchema = z.string().min(1).max(64).regex(/^[a-z0-9][a-z0-9._-]*$/, "must be the EVENT_NAMESPACE of the requester");

/** What every order names: its envelope, its request, its requester and its file. */
export const OrderAddressSchema = EnvelopeSchema.extend({
    request: OrderRequestSchema,
    requester: RequesterSchema,
    file: z.object({ uuid: z.uuid() }),
});

/** The order `issue_read_grant`. */
export const IssueReadGrantOrderSchema = OrderAddressSchema.extend({
    rendition: z.string().min(1).max(120),
    expires_in_seconds: z.number().int().min(60).optional(),
    max_uses: z.number().int().min(1).max(1_000_000).nullable().optional(),
});

/** The attachment of `store_attachment`: the body of the API with its kind and key. */
export const OrderAttachmentSchema = AttachmentWriteSchema.extend({
    kind: AttachmentName.max(40),
    key: AttachmentName,
});

/** What `store_attachment` does when the attachment is already there. */
export const ReplacePolicySchema = z.enum(["always", "generated_only", "never"]);

/** The order `store_attachment`. */
export const StoreAttachmentOrderSchema = OrderAddressSchema.extend({
    attachment: OrderAttachmentSchema,
    replace: ReplacePolicySchema,
});

/**
 * Enough of `store_attachment` to answer it: an order that has this but whose
 * attachment does not validate is refused with `invalid_attachment` instead of
 * being ignored.
 */
export const StoreAttachmentAddressSchema = OrderAddressSchema.extend({
    attachment: z.object({ kind: z.string().min(1).max(40), key: z.string().min(1).max(120) }),
});
