import { z } from "zod";

/** A BCP 47 language tag, or `mul` for several. */
export const LanguageTag = z.string().regex(/^(mul|[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*)$/, "must be a BCP 47 tag");

/** The metadata of a file: at most 64 pairs and 4 KiB in total. */
export const Metadata = z
    .record(z.string().min(1).max(128).regex(/^[A-Za-z0-9_.:-]+$/, "keys use letters, digits, _ . : -"), z.string().max(1024))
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
export const MediaType = z.string().min(3).max(255).regex(/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+(\s*;.*)?$/i, "must be a media type");

/**
 * Body of `POST /v1/libraries/{provider}`: what every provider shares. What is
 * of the provider comes in its block, named after it, which the provider module
 * reads: it says where the library is there.
 */
export const LibraryRegistrationSchema = z.looseObject({
    name: z.string().min(1).max(255),
});

/** Body of `PATCH /v1/libraries/{provider}/{external_id}`: the name, the block of the provider, or both. */
export const LibraryUpdateSchema = z.looseObject({
    name: z.string().min(1).max(255).optional(),
});

/** Body of `PUT /v1/libraries/{provider}/{external_id}/credentials`. */
export const CredentialsWriteSchema = z.object({
    credentials: z.record(z.string().min(1).max(80), z.string().min(1).max(16_384)),
}).strict();

/** Body of `POST /v1/libraries/{provider}/{external_id}/files`. */
export const FileCreateSchema = z.object({
    name: z.string().min(1).max(1024),
    media_type: MediaType,
    size_bytes: z.number().int().min(0).optional(),
    folder: FolderPath.nullable().optional(),
    metadata: Metadata.default({}),
    source_url: z.url({ protocol: /^https?$/ }).optional(),
}).strict();

/**
 * The fields of `POST /v1/libraries/{provider}/{external_id}/files/upload` that come before the
 * file, once read from the form: `metadata` as an object.
 */
export const FileUploadFormSchema = z.object({
    name: z.string().min(1).max(1024).optional(),
    media_type: MediaType.optional(),
    folder: FolderPath.nullable().optional(),
    metadata: Metadata.default({}),
}).strict();

/** Body of `PATCH /v1/files/{uuid}`. */
export const FileUpdateSchema = z.object({
    name: z.string().min(1).max(1024).optional(),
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
    folder: z.string().max(1024).optional(),
    status: z.enum(["pending_upload", "processing", "available", "failed", "expired"]).optional(),
    media_type: z.string().max(255).optional(),
    q: z.string().min(1).max(1024).optional(),
    updated_since: z.iso.datetime({ offset: true }).optional(),
    include: z.union([z.string(), z.array(z.string())]).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.string().max(512).optional(),
}).strict();

/** Query of a single read with extras. */
export const IncludeQuerySchema = z.object({
    include: z.union([z.string(), z.array(z.string())]).optional(),
}).strict();

/** The page of a list read by page only: `page` from 1 and `limit`. */
const PageOnly = {
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(200).default(50),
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
            name: z.string().min(1).max(1024).optional(),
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

/** Body of an attachment. */
export const AttachmentWriteSchema = z.object({
    label: z.string().max(255).nullable().optional(),
    language: LanguageTag.nullable().optional(),
    origin: z.enum(["manual", "generated"]).default("manual"),
    media_type: MediaType,
    content: z.string().min(1),
    encoding: z.enum(["utf-8", "base64"]).default("utf-8"),
}).strict();

/** Kind and key of an attachment. */
export const AttachmentName = z.string().min(1).max(120).regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/, "use letters, digits, _ . : -");

/** Query of `GET /v1/files/{uuid}/attachments`; the whole list comes in one answer. */
export const AttachmentListQuerySchema = z.object({
    kind: AttachmentName.max(40).optional(),
    ...PageOnly,
}).strict();

/** Body of `POST /v1/files/{uuid}/attachments/batch`. */
export const AttachmentBatchSchema = z.object({
    items: z.array(AttachmentWriteSchema.extend({
        kind: AttachmentName.max(40),
        key: AttachmentName,
        if_match: z.string().regex(/^"?[0-9a-f]{64}"?$/).optional(),
        if_none_match: z.literal("*").optional(),
    }).strict()).min(1).max(64),
}).strict();

/** Body of `POST /v1/files/{uuid}/grants`. */
export const GrantCreateSchema = z.object({
    rendition: z.string().min(1).max(120).default("original"),
    expires_in_seconds: z.number().int().min(60).optional(),
    max_uses: z.number().int().min(1).max(1_000_000).nullable().optional(),
}).strict();
