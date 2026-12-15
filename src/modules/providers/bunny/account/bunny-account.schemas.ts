import { z } from "zod";
import { LibraryKeySchema } from "../../../../types/api/api.schemas";

/** Settings of the library this module registers, written in the block of its provider as in `POST /v1/libraries`. */
const Settings = z.record(z.string(), z.unknown()).default({});

/** Query of `GET /v1/providers/bunny-stream/video-libraries`: the page. */
export const BunnyVideoLibraryListQuerySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(200).default(50),
}).strict();

/** Body of `POST /v1/providers/bunny-stream/video-libraries`. */
export const BunnyVideoLibraryCreateSchema = z.object({
    name: z.string().trim().min(1).max(255),
    key: LibraryKeySchema.optional(),
    bunny_stream: Settings,
    webhook: z.boolean().default(true),
}).strict();

/** Body of `POST /v1/providers/bunny-stream/video-libraries/{id}/registration`. */
export const BunnyVideoLibraryRegistrationSchema = z.object({
    key: LibraryKeySchema.optional(),
    bunny_stream: Settings,
    webhook: z.boolean().default(true),
}).strict();

/** Body of `POST /v1/providers/bunny-storage/storage-zones`. */
export const BunnyStorageZoneCreateSchema = z.object({
    name: z.string().trim().min(1).max(64).regex(/^[a-z0-9-]+$/, "name has only lower-case letters, digits and hyphens"),
    key: LibraryKeySchema.optional(),
    region: z.string().trim().regex(/^[A-Z]{2,3}$/, "region is a Bunny region code such as DE or NY").default("DE"),
    bunny_storage: Settings,
}).strict();

/** The id of a video library of the account, in a path. */
export const BunnyVideoLibraryIdSchema = z.string().regex(/^\d{1,18}$/, "the id of a Bunny video library is a number");
