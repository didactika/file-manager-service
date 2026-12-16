import { z } from "zod";
import StorableText from "../utils/storable-text.utils";

/** Whether the database can keep a text: without NUL characters nor broken UTF-16. */
const withoutNul = (value: string): boolean => StorableText.is(value);

/** Why a text the database cannot keep is refused. */
const NUL_MESSAGE = StorableText.MESSAGE;

/**
 * A text the service keeps: `min` to `max` characters, without NUL
 * characters nor broken UTF-16.
 *
 * @param min - The fewest characters.
 * @param max - The most characters.
 * @returns The schema.
 */
export const StoredText = (min: number, max: number) => z.string().min(min).max(max).refine(withoutNul, NUL_MESSAGE);

/**
 * A whole number written in decimal digits, read from a query string. Anything
 * else (`0x10`, `1e1`, ` 7`) is left as it came and refused by the number schema.
 *
 * @param schema - The number it must then be.
 * @returns The schema.
 */
export const digits = (schema: z.ZodNumber): z.ZodType<number> => z.preprocess((value) => (typeof value === "string" && /^\d{1,16}$/.test(value) ? Number(value) : value), schema);

/** The name of a file. */
export const FileName = StoredText(1, 1024);

/** Content written in base64: groups of four characters, with padding only at the end; line breaks are allowed. */
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

/**
 * Checks the content of an attachment against its encoding: base64 that is
 * really base64 and holds at least one byte, or text the database can keep. Without
 * it, a content that is not base64 would be decoded into nothing, or into
 * something else, and stored as if it were the one sent.
 *
 * @param value - The attachment.
 * @param context - Where the problems go.
 */
export const checkAttachmentContent = (value: { content: string; encoding: "utf-8" | "base64" }, context: z.RefinementCtx): void => {
    if (value.encoding === "base64") {
        const compact = value.content.replace(/[\r\n]+/g, "");

        if (!BASE64.test(compact) || compact.length === 0) context.addIssue({ code: "custom", path: ["content"], message: "content is not valid base64" });
    } else if (!withoutNul(value.content)) {
        context.addIssue({ code: "custom", path: ["content"], message: `${NUL_MESSAGE}; send binary content in base64` });
    }
};

/** A BCP 47 language tag, or `mul` for several. */
export const LanguageTag = z.string().regex(/^(mul|[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*)$/, "must be a BCP 47 tag");

/** The metadata of a file: at most 64 pairs and 4 KiB in total. */
export const Metadata = z
    .record(z.string().min(1).max(128).regex(/^[A-Za-z0-9_.:-]+$/, "keys use letters, digits, _ . : -"), StoredText(0, 1024))
    .refine((value) => Object.keys(value).length <= 64, "metadata holds at most 64 pairs")
    .refine((value) => Buffer.byteLength(JSON.stringify(value)) <= 4096, "metadata holds at most 4 KiB");

/** A path of a folder inside a library. */
export const FolderPath = z
    .string()
    .min(1)
    .max(1024)
    .refine((value) => !value.startsWith("/") && !value.includes("\\") && ![...value].some((character) => character.charCodeAt(0) < 32), "folder must be a relative path without control characters")
    .refine((value) => !value.split("/").some((part) => part === "" || part === "." || part === ".."), "folder must not have empty, . or .. parts")
    .transform((value) => value.replace(/\/+$/, ""));

/** A media type. */
export const MediaType = z.string().min(3).max(255).regex(/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+(\s*;.*)?$/i, "must be a media type").refine(withoutNul, NUL_MESSAGE);

/** A media type to filter by: `type/subtype`, or `type/*` for every subtype of a type. */
export const MediaTypeFilter = z.string().max(255).regex(/^[a-z0-9!#$&^_.+-]+\/(\*|[a-z0-9!#$&^_.+-]+)$/i, "must be a media type, or type/* for every subtype");

/**
 * Body of `POST /v1/libraries/{provider}`: what every provider shares. What is
 * of the provider comes in its block, named after it, which the provider module
 * reads: it says where the library is there.
 */
export const LibraryRegistrationSchema = z.looseObject({
    name: StoredText(1, 255),
});

/** Body of `PATCH /v1/libraries/{provider}/{external_id}`: the name, the block of the provider, or both. */
export const LibraryUpdateSchema = z.looseObject({
    name: StoredText(1, 255).optional(),
});

/** Body of `PUT /v1/libraries/{provider}/{external_id}/credentials`. */
export const CredentialsWriteSchema = z.object({
    credentials: z.record(z.string().min(1).max(80), StoredText(1, 16_384)),
}).strict();

/** Body of `POST /v1/libraries/{provider}/{external_id}/files`. */
export const FileCreateSchema = z.object({
    name: FileName,
    media_type: MediaType,
    size_bytes: z.number().int().min(0).optional(),
    folder: FolderPath.nullable().optional(),
    metadata: Metadata.default({}),
    source_url: z.url({ protocol: /^https?$/ }).optional(),
}).strict();

/**
 * The fields of `POST /v1/libraries/{provider}/{external_id}/files/upload` that come before the
 * file, once read from the form: `metadata` as an object, and `name` and
 * `media_type` given the name and the type of the file sent when the form has
 * none, so that those are checked too.
 */
export const FileUploadFormSchema = z.object({
    name: FileName,
    media_type: MediaType,
    folder: FolderPath.nullable().optional(),
    metadata: Metadata.default({}),
}).strict();

/** Body of `PATCH /v1/files/{uuid}`. */
export const FileUpdateSchema = z.object({
    name: FileName.optional(),
    folder: FolderPath.nullable().optional(),
    metadata: Metadata.optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "nothing to change");

/**
 * Uuids given in a query: one parameter repeated, a list separated by commas,
 * or both; at most 200.
 */
export const UuidListQuery = z.union([z.string(), z.array(z.string())])
    .transform((value) => (Array.isArray(value) ? value : [value]).flatMap((one) => one.split(",")).map((one) => one.trim()).filter((one) => one.length > 0))
    .pipe(z.array(z.uuid()).min(1).max(200));

/** Query of `GET /v1/libraries/{provider}/{external_id}/files`. */
export const FileListQuerySchema = z.object({
    uuid: UuidListQuery.optional(),
    folder: FolderPath.optional(),
    status: z.enum(["pending_upload", "processing", "available", "failed", "expired"]).optional(),
    media_type: MediaTypeFilter.optional(),
    q: z.string().min(1).max(1024).optional(),
    updated_since: z.iso.datetime({ offset: true }).optional(),
    include: z.union([z.string(), z.array(z.string())]).optional(),
    page: digits(z.number().int().min(1)).optional(),
    limit: digits(z.number().int().min(1).max(200)).default(50),
    cursor: z.string().max(512).optional(),
}).strict();

/** Where a page of files read by cursor starts: after this file, newest first. */
export const FileCursorSchema = z.object({
    created_at: z.iso.datetime({ offset: true }),
    uuid: z.uuid(),
});

/** Query of a single read with extras. */
export const IncludeQuerySchema = z.object({
    include: z.union([z.string(), z.array(z.string())]).optional(),
}).strict();

/** The page of a list read by page only: `page` from 1 and `limit`. */
const PageOnly = {
    page: digits(z.number().int().min(1)).default(1),
    limit: digits(z.number().int().min(1).max(200)).default(50),
};

/** Query of `GET /v1/providers`: the page. */
export const ProviderListQuerySchema = z.object(PageOnly).strict();

/** Query of `GET /v1/libraries` and of `GET /v1/libraries/{provider}`: the page. */
export const LibraryListQuerySchema = z.object(PageOnly).strict();

/** Query of `GET /v1/libraries/{provider}/{external_id}/folders`: `parent` and the page. */
export const FolderListQuerySchema = z.object({
    parent: FolderPath.optional(),
    ...PageOnly,
}).strict();

/** Body of `POST /v1/files/batch/get`. */
export const BatchGetSchema = z.object({
    uuids: z.array(z.uuid()).min(1).max(500),
    include: z.array(z.enum(["renditions", "attachments"])).optional(),
}).strict();

/** Body of `POST /v1/files/batch/update`. */
export const BatchUpdateSchema = z.object({
    items: z.array(z.object({
        uuid: z.uuid(),
        changes: z.object({
            name: FileName.optional(),
            folder: FolderPath.nullable().optional(),
            metadata: Metadata.optional(),
        }).strict(),
    }).strict()).min(1).max(10_000),
}).strict();

/** Body of `POST /v1/files/batch/delete`. */
export const BatchDeleteSchema = z.object({
    uuids: z.array(z.uuid()).min(1).max(10_000),
}).strict();

/** Body of `POST /v1/libraries/{provider}/{external_id}/folders`. */
export const FolderCreateSchema = z.object({ path: FolderPath }).strict();

/** Query of `DELETE /v1/libraries/{provider}/{external_id}/folders`. */
export const FolderDeleteQuerySchema = z.object({ path: FolderPath }).strict();

/**
 * The fields of an attachment, without the check of its content against its
 * encoding, which every schema built on it adds once complete.
 */
export const AttachmentFields = z.object({
    label: StoredText(0, 255).nullable().optional(),
    language: LanguageTag.nullable().optional(),
    origin: z.enum(["manual", "generated"]).default("manual"),
    media_type: MediaType,
    content: z.string().min(1),
    encoding: z.enum(["utf-8", "base64"]).default("utf-8"),
}).strict();

/** Body of an attachment. */
export const AttachmentWriteSchema = AttachmentFields.superRefine(checkAttachmentContent);

/** Kind and key of an attachment. */
export const AttachmentName = z.string().min(1).max(120).regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/, "use letters, digits, _ . : -");

/** The kind and the key an address of an attachment names. */
export const AttachmentPath = z.object({
    kind: AttachmentName.max(40),
    key: AttachmentName,
});

/** Query of `GET /v1/files/{uuid}/attachments`; the whole list comes in one answer. */
export const AttachmentListQuerySchema = z.object({
    kind: AttachmentName.max(40).optional(),
    ...PageOnly,
}).strict();

/** Body of `POST /v1/files/{uuid}/attachments/batch`. */
export const AttachmentBatchSchema = z.object({
    items: z.array(AttachmentFields.extend({
        kind: AttachmentName.max(40),
        key: AttachmentName,
        if_match: z.string().regex(/^"?[0-9a-f]{64}"?$/).optional(),
        if_none_match: z.literal("*").optional(),
    }).strict().superRefine(checkAttachmentContent)).min(1).max(64),
}).strict();

/** Body of `POST /v1/files/{uuid}/grants`. */
export const GrantCreateSchema = z.object({
    rendition: z.string().min(1).max(120).default("original"),
    expires_in_seconds: z.number().int().min(60).optional(),
    max_uses: z.number().int().min(1).max(1_000_000).nullable().optional(),
}).strict();
