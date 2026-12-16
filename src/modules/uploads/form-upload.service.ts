import { Injectable, Logger } from "@nestjs/common";
import type { Readable } from "node:stream";
import type { z } from "zod";
import { MultipartError } from "../../shared/http/multipart-error";
import { MultipartReader } from "../../shared/http/multipart-reader";
import { ProblemError } from "../../shared/http/problem.error";
import { FileUpdateSchema, FileUploadFormSchema } from "../../shared/http/api.schemas";
import { FilesService } from "../files/files.service";
import { UploadsService } from "./uploads.service";
import type { Identity } from "../../types/auth/identity.types";
import type { NewFileFields } from "../../types/files/files.types";
import type { MultipartFile } from "../../types/http/multipart.types";
import type { LibraryName } from "../../types/libraries/libraries.types";
import type { CreatedForUpload } from "../../types/uploads/uploads.types";

/** The largest plain field of the form, in bytes. */
const FIELD_BYTES = 64 * 1024;

/** The largest block of headers of a part of the form, in bytes. */
const HEADER_BYTES = 16 * 1024;

/**
 * `POST /v1/libraries/{provider}/{external_id}/files/upload`: a file and its content in one
 * `multipart/form-data` request, with its fields in any order. The content
 * goes to the provider as it arrives, never kept on the service's disk nor
 * whole in its memory, so the file is created with the fields read before it
 * and those that come after it are applied once the content is in. Only
 * `media_type` has to come before the file, because it says how the content
 * that follows is stored.
 */
@Injectable()
export class FormUploadService {
    private readonly logger = new Logger(FormUploadService.name);

    public constructor(
        private readonly files: FilesService,
        private readonly uploads: UploadsService,
    ) {}

    /**
     * Reads the form, creates the file and passes its content on.
     *
     * @param identity - The caller.
     * @param library - The library.
     * @param body - The body of the request, as a stream.
     * @param contentType - The `Content-Type` header.
     * @returns The file: `available`, or `pending` while the provider processes it.
     * @throws ProblemError 400 when the form cannot be read or describes the file wrongly, 413 when the content is too large.
     */
    public async upload(identity: Identity, library: LibraryName, body: unknown, contentType: string | undefined): Promise<Record<string, unknown>> {
        const boundary = MultipartReader.boundaryOf(contentType);
        const stream = body && typeof (body as Readable).pipe === "function" ? (body as Readable) : null;

        if (!boundary || !stream) {
            stream?.resume();

            throw ProblemError.invalid("Send a multipart/form-data body with the content in a field named file.");
        }

        const fields = new Map<string, string[]>();
        const late = new Map<string, string[]>();
        let created: CreatedForUpload | null = null;
        let seen = false;

        try {
            await new MultipartReader(boundary, { fileBytes: this.uploads.limit(), fieldBytes: FIELD_BYTES, headerBytes: HEADER_BYTES }).read(stream, {
                onField: (name, value) => {
                    const target = seen ? late : fields;

                    target.set(name, [...(target.get(name) ?? []), value]);
                },
                onFile: async (part) => {
                    if (part.field !== "file") throw ProblemError.invalid(`The form has a file in the field ${part.field}; send the content in a field named file.`);
                    if (seen) throw ProblemError.invalid("Send one file per request.");

                    seen = true;
                    created = await this.files.createForUpload(identity, library, FormUploadService.describe(fields, part));
                    await this.uploads.deliver(created.library, created.file, part.stream, null, created.file.mediaType);
                },
            });

            const described = created as CreatedForUpload | null;

            if (described && late.size > 0) await this.files.update(identity, described.file.uuid, FormUploadService.changes(late));
        } catch (error) {
            const failed = created as CreatedForUpload | null;

            if (failed) {
                await this.files.delete(identity, failed.file.uuid).catch((cleanup: unknown) => {
                    if (cleanup instanceof ProblemError && (cleanup.status === 404 || cleanup.status === 410)) return;

                    this.logger.error(`Could not remove the file ${failed.file.uuid} of a form that failed; a synchronisation or the check of its upload removes it: ${cleanup instanceof Error ? cleanup.message : String(cleanup)}`);
                });
            }

            throw FormUploadService.problem(error);
        }

        const done = created as CreatedForUpload | null;

        if (!done) throw ProblemError.invalid("The form has no file; send the content in a field named file.");

        return { file: await this.files.get(identity, done.file.uuid) };
    }

    /**
     * The file as the fields before it describe it. `name` defaults to the name
     * of the file sent and `media_type` to the type declared for it, both
     * checked as if they had been sent as fields; `metadata` comes as a JSON
     * object.
     *
     * @param fields - The fields read so far.
     * @param part - The file part.
     * @returns The file.
     * @throws ZodError when a field is unknown or invalid; ProblemError 400 when `metadata` is not JSON.
     */
    private static describe(fields: ReadonlyMap<string, readonly string[]>, part: MultipartFile): NewFileFields {
        const values = FormUploadService.values(fields);
        const form = FileUploadFormSchema.parse({
            ...values,
            name: values.name ?? (part.filename || "file"),
            media_type: values.media_type ?? (part.mediaType || "application/octet-stream"),
        });

        return { name: form.name, media_type: form.media_type, folder: form.folder ?? null, metadata: form.metadata };
    }

    /**
     * What the fields that came after the file change in it.
     *
     * @param fields - The fields read after the file.
     * @returns The changes.
     * @throws ZodError when a field is unknown or invalid; ProblemError 400 when `media_type` is among them or `metadata` is not JSON.
     */
    private static changes(fields: ReadonlyMap<string, readonly string[]>): z.infer<typeof FileUpdateSchema> {
        if (fields.has("media_type")) throw ProblemError.invalid("media_type says how the content is stored, so it comes before the file in the form; without it, the type declared for the file is used.");

        return FileUpdateSchema.parse(FormUploadService.values(fields));
    }

    /**
     * The fields of the form as values: `metadata` as the object its JSON
     * says, and the last value of any other field.
     *
     * @param fields - The fields as read.
     * @returns The values, not yet validated.
     * @throws ProblemError 400 when `metadata` is not JSON.
     */
    private static values(fields: ReadonlyMap<string, readonly string[]>): Record<string, unknown> {
        const raw: Record<string, unknown> = {};

        for (const [name, values] of fields) {
            if (name === "metadata") {
                raw.metadata = FormUploadService.json(values.at(-1) ?? "");
            } else {
                raw[name] = values.at(-1);
            }
        }

        return raw;
    }

    /**
     * The value of a JSON field.
     *
     * @param value - The text of the field.
     * @returns The value.
     * @throws ProblemError 400 when it is not JSON.
     */
    private static json(value: string): unknown {
        try {
            return JSON.parse(value);
        } catch {
            throw ProblemError.invalid("metadata must be a JSON object, such as {\"unit\":\"01\"}.");
        }
    }

    /**
     * The answer to an error of the upload.
     *
     * @param error - The error.
     * @returns The error to throw.
     */
    private static problem(error: unknown): unknown {
        if (!(error instanceof MultipartError)) return error;
        if (error.failure === "file_too_large") return UploadsService.tooLarge();
        if (error.failure === "field_too_large") return ProblemError.invalid(`A field of the form is larger than ${FIELD_BYTES} bytes.`);

        return ProblemError.invalid("The multipart/form-data body could not be read.");
    }
}
