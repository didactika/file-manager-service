import { z } from "zod";
import { AttachmentFields, AttachmentName, checkAttachmentContent, LanguageTag, StoredText } from "../../shared/http/api.schemas";
import type { NamedAttachment } from "../../types/attachments/attachments.types";

/** The envelope every message carries. */
const EnvelopeSchema = z.object({
    uuid: z.uuid(),
    fired_at: z.iso.datetime({ offset: true }),
});

/** The request of an order: the identifier the requester chose, and its own reference. */
export const OrderRequestSchema = z.object({
    uuid: z.uuid(),
    reference: StoredText(0, 200).nullable().optional(),
});

/** The `EVENT_NAMESPACE` of the service that sends an order. */
export const RequesterSchema = z.string().min(1).max(64).regex(/^[a-z0-9][a-z0-9._-]*$/, "must be the EVENT_NAMESPACE of the requester");

/** What every order names: its envelope, its request and its requester. */
export const OrderOriginSchema = EnvelopeSchema.extend({
    request: OrderRequestSchema,
    requester: RequesterSchema,
});

/**
 * Enough of an order to answer it when it is not valid: its envelope, its
 * request and its requester, whatever its `reference` holds; the answer gives
 * back at most 200 characters of it, with what the database cannot keep
 * replaced.
 */
export const AnswerableOriginSchema = EnvelopeSchema.extend({
    request: z.object({ uuid: z.uuid(), reference: z.string().nullable().optional() }),
    requester: RequesterSchema,
});

/** Enough of an order about a file to answer it when it is not valid. */
export const AnswerableAddressSchema = AnswerableOriginSchema.extend({
    file: z.object({ uuid: z.uuid() }),
});

/** What every order about a file names: its envelope, its request, its requester and its file. */
export const OrderAddressSchema = OrderOriginSchema.extend({
    file: z.object({ uuid: z.uuid() }),
});

/** A grant named by an order. */
const OrderGrantSchema = z.object({ uuid: z.uuid() });

/** How many grants one `revoke_read_grant` names at most. */
export const REVOKE_MAX_GRANTS = 100;

/**
 * The order `revoke_read_grant`: one grant in `grant`, or several in
 * `grants`, never both. The grants come out as one list of `uuid`s, each once.
 */
export const RevokeReadGrantOrderSchema = OrderOriginSchema.extend({
    grant: OrderGrantSchema.optional(),
    grants: z.array(OrderGrantSchema).min(1).max(REVOKE_MAX_GRANTS).optional(),
})
    .refine((order) => (order.grant === undefined) !== (order.grants === undefined), { message: "name the grants in grant or in grants, one of the two", path: ["grants"] })
    .transform((order) => ({
        uuid: order.uuid,
        fired_at: order.fired_at,
        request: order.request,
        requester: order.requester,
        grantUuids: [...new Set((order.grants ?? [order.grant!]).map((grant) => grant.uuid.toLowerCase()))],
    }));

/** The order `issue_read_grant`. */
export const IssueReadGrantOrderSchema = OrderAddressSchema.extend({
    rendition: StoredText(1, 120),
    expires_in_seconds: z.number().int().min(60).optional(),
    max_uses: z.number().int().min(1).max(1_000_000).nullable().optional(),
});

/** The attachment of `store_attachment`: the body of the API with its kind and key. */
export const OrderAttachmentSchema = AttachmentFields.extend({
    kind: AttachmentName.max(40),
    key: AttachmentName,
}).superRefine(checkAttachmentContent);

/** What `store_attachment` does when the attachment is already there. */
export const ReplacePolicySchema = z.enum(["always", "generated_only", "never"]);

/** The order `store_attachment`. */
export const StoreAttachmentOrderSchema = OrderAddressSchema.extend({
    attachment: OrderAttachmentSchema,
    replace: ReplacePolicySchema,
});

/**
 * How `read_attachment` names the attachment: its kind and exactly one of its
 * key and its language, with the origin it must have when the order says one.
 * A field given as null counts as not given.
 */
export const ReadAttachmentNameSchema = z.object({
    kind: AttachmentName.max(40),
    key: AttachmentName.nullish(),
    language: LanguageTag.nullish(),
    origin: z.enum(["manual", "generated"]).nullish(),
})
    .refine((named) => ((named.key ?? null) === null) !== ((named.language ?? null) === null), { message: "name the attachment by its key or by its language, one of the two", path: ["key"] })
    .transform((named): NamedAttachment => ({
        kind: named.kind,
        ...(named.key ? { key: named.key } : {}),
        ...(named.language ? { language: named.language } : {}),
        ...(named.origin ? { origin: named.origin } : {}),
    }));

/** The order `read_attachment`. */
export const ReadAttachmentOrderSchema = OrderAddressSchema.extend({
    attachment: ReadAttachmentNameSchema,
});

/**
 * Enough of `store_attachment` to answer it: an order that has this but whose
 * attachment does not validate is refused with `invalid_attachment` instead of
 * being ignored.
 */
export const StoreAttachmentAddressSchema = AnswerableAddressSchema.extend({
    attachment: z.object({ kind: z.string().min(1).max(40), key: z.string().min(1).max(120) }),
});
