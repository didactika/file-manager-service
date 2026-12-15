import { z } from "zod";
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma, ProcessType } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { PrismaService } from "../../database/prisma.service";
import { activeClient, runTransaction } from "../../database/transaction-context";
import { ProblemError } from "../../shared/http/problem.error";
import { AddressGuard } from "../../shared/utils/address-guard";
import CursorUtils from "../../shared/utils/cursor.utils";
import HashUtils from "../../shared/utils/hash.utils";
import { Semaphore } from "../../shared/utils/semaphore";
import { AuditService } from "../audit/audit.service";
import LibraryAccess from "../auth/library-access";
import { EventOutbox } from "../events/event-outbox";
import LibraryNames from "../libraries/library-names";
import { LibraryResolver } from "../libraries/library.resolver";
import type { OpenLibrary } from "../../types/libraries/library-resolver.types";
import { ProviderRegistry } from "../providers/core/provider-registry";
import { ProcessQueueService } from "../queue/process-queue.service";
import { TasksService } from "../tasks/tasks.service";
import FileMapper from "./file.mapper";
import type { FileWithLibrary, Include, NewFileFields } from "../../types/files/files.types";
import { FileStateService } from "./file-state.service";
import type { BatchDeleteSchema, BatchGetSchema, BatchUpdateSchema, FileCreateSchema, FileListQuerySchema, FileUpdateSchema } from "../../types/api/api.schemas";
import type { Identity } from "../../types/auth/identity.types";
import type { NewObject, Rendition, ReservedObject, UploadGrant } from "../../types/providers/provider.types";
import type { PageSlice } from "../../types/http/hal.types";
import type { LibraryName } from "../../types/libraries/libraries.types";
import type { CreatedForUpload } from "../../types/uploads/uploads.types";

/** Batches up to this size are done inside the call; larger ones become a task. */
export const BATCH_SYNC_LIMIT = 100;

/**
 * Files: create them and hand out the upload grant, read, list, change, delete
 * and refresh them, one by one and in batches.
 */
@Injectable()
export class FilesService {
    private readonly guard: AddressGuard;

    public constructor(
        private readonly config: ConfigService,
        private readonly prisma: PrismaService,
        private readonly resolver: LibraryResolver,
        private readonly providers: ProviderRegistry,
        private readonly state: FileStateService,
        private readonly outbox: EventOutbox,
        private readonly audit: AuditService,
        private readonly queue: ProcessQueueService,
        private readonly tasks: TasksService,
    ) {
        this.guard = new AddressGuard(config.getOrThrow<string[]>("SOURCE_URL_ALLOWED_HOSTS"), config.getOrThrow<boolean>("ALLOW_PRIVATE_NETWORKS"));
    }

    /**
     * Creates a file and hands out the permission to upload its content, or asks
     * the provider to copy it from an address.
     *
     * @param identity - The caller.
     * @param libraryName - The library.
     * @param body - The file.
     * @returns The file and its upload grant.
     */
    public async create(identity: Identity, libraryName: LibraryName, body: z.infer<typeof FileCreateSchema>): Promise<Record<string, unknown>> {
        const library = await this.resolver.open(identity, libraryName);
        const uuid = randomUUID();
        const object: NewObject = { uuid, name: body.name, mediaType: body.media_type, sizeBytes: body.size_bytes, folder: body.folder ?? null };

        if (body.source_url) {
            library.provider.require("copy_from_url");
            await this.guard.check(body.source_url);
        }

        if (body.size_bytes !== undefined && body.size_bytes > this.config.getOrThrow<number>("PROXY_UPLOAD_MAX_BYTES") && !library.provider.can("direct_upload") && !body.source_url) {
            throw ProblemError.unprocessable("upload_too_large", "The content is larger than this deployment accepts through the service.");
        }

        const reserved = await library.provider.reserve(library.context, object);
        const expiresAt = new Date(Date.now() + this.config.getOrThrow<number>("UPLOAD_GRANT_SECONDS") * 1000);
        let upload: UploadGrant | null = null;
        let proxyToken: string | null = null;

        if (body.source_url) {
            await library.provider.copyFrom(library.context, reserved.providerRef, body.source_url);
        } else if (library.provider.can("direct_upload")) {
            upload = await library.provider.uploadGrant(library.context, reserved.providerRef, object, expiresAt);
        } else {
            proxyToken = HashUtils.token();
            upload = { protocol: "put", url: `${this.config.getOrThrow<string>("PUBLIC_BASE_URL")}/v1/uploads/${proxyToken}`, headers: { "content-type": body.media_type }, expiresAt };
        }

        const file = await this.record(library, uuid, body, reserved, upload?.protocol ?? "copy", proxyToken, expiresAt);

        this.audit.record({ subject: identity.subject, action: "create_file", target: LibraryNames.path(libraryName), targetUuid: uuid, result: "ok" });

        return {
            file: this.view(file),
            upload: upload ? { protocol: upload.protocol, url: upload.url, headers: upload.headers, expires_at: upload.expiresAt.toISOString() } : null,
        };
    }

    /**
     * Creates a file whose content comes through the service in the same
     * request, as `POST /v1/libraries/{library}/files/upload` does: no upload
     * grant is handed out, whatever the provider can sign.
     *
     * @param identity - The caller.
     * @param libraryName - The library.
     * @param fields - The file, as the form described it.
     * @returns The open library and the file, pending its content.
     */
    public async createForUpload(identity: Identity, libraryName: LibraryName, fields: NewFileFields): Promise<CreatedForUpload> {
        const library = await this.resolver.open(identity, libraryName);
        const uuid = randomUUID();
        const reserved = await library.provider.reserve(library.context, { uuid, name: fields.name, mediaType: fields.media_type, folder: fields.folder ?? null });
        const expiresAt = new Date(Date.now() + this.config.getOrThrow<number>("UPLOAD_GRANT_SECONDS") * 1000);
        const file = await this.record(library, uuid, fields, reserved, "multipart", null, expiresAt);

        this.audit.record({ subject: identity.subject, action: "create_file", target: LibraryNames.path(libraryName), targetUuid: uuid, result: "ok" });

        return { library, file };
    }

    /**
     * Records a new file, pending its content, with its upload, its first check
     * and `file_created`, all in one transaction.
     *
     * @param library - The open library.
     * @param uuid - The `uuid` of the file.
     * @param fields - The file.
     * @param reserved - What the provider reserved.
     * @param protocol - How the content arrives.
     * @param proxyToken - The token of an upload through the service, if any.
     * @param expiresAt - When the upload expires.
     * @returns The file with its library.
     */
    private async record(library: OpenLibrary, uuid: string, fields: NewFileFields, reserved: ReservedObject, protocol: string, proxyToken: string | null, expiresAt: Date): Promise<FileWithLibrary> {
        return await runTransaction(async (tx) => {
            if (fields.folder) await tx.folder.createMany({ data: [{ libraryId: library.row.id, path: fields.folder }], skipDuplicates: true });

            const created = await tx.file.create({
                data: {
                    uuid,
                    libraryId: library.row.id,
                    folder: fields.folder ?? null,
                    name: fields.name,
                    mediaType: fields.media_type,
                    sizeBytes: fields.size_bytes === undefined ? null : BigInt(fields.size_bytes),
                    metadata: fields.metadata,
                    providerRef: reserved.providerRef,
                    providerData: (reserved.providerData ?? {}) as object,
                },
                include: { library: true },
            });

            await tx.upload.create({ data: { fileId: created.id, protocol, tokenHash: proxyToken ? HashUtils.sha256(proxyToken) : null, expiresAt } });
            await tx.deletedRecord.deleteMany({ where: { modelName: "file", key: FileStateService.markKey(library.row.id, reserved.providerRef) } });
            await this.queue.enqueue(ProcessType.UPLOAD_VERIFICATION, { fileUuid: uuid, since: new Date().toISOString() }, { availableAt: new Date(Date.now() + this.config.getOrThrow<number>("UPLOAD_VERIFICATION_INTERVAL_MS")) });
            await this.outbox.record([{ name: "file_created", body: { file: FileMapper.sheet(created) } }]);

            return created;
        });
    }

    /**
     * One page of the files of a library, newest first. Filters: uuids (any of
     * them), folder (exact), status (exact), media type (exact or `type/*`),
     * `q` (the name contains it, whatever the case, or it is the uuid of the
     * file or its id at the provider) and the last change.
     *
     * @param identity - The caller.
     * @param libraryName - The library.
     * @param query - Filters, extras and the page.
     * @returns The page.
     */
    public async list(identity: Identity, libraryName: LibraryName, query: z.infer<typeof FileListQuerySchema>): Promise<PageSlice<Record<string, unknown>>> {
        if (query.page !== undefined && query.cursor !== undefined) throw ProblemError.invalid("Send page or cursor, not both.");

        const library = await this.resolver.open(identity, libraryName);
        const include = FilesService.include(query.include);
        const where: Prisma.FileWhereInput = { libraryId: library.row.id };

        if (query.folder !== undefined) where.folder = query.folder;
        if (query.status) where.status = query.status;
        if (query.uuid) where.uuid = { in: query.uuid };
        if (query.q) {
            where.OR = [
                { name: { contains: query.q, mode: "insensitive" } },
                { providerRef: query.q },
                ...(z.uuid().safeParse(query.q).success ? [{ uuid: query.q.toLowerCase() }] : []),
            ];
        }
        if (query.updated_since) where.updatedAt = { gte: new Date(query.updated_since) };
        if (query.media_type) where.mediaType = query.media_type.endsWith("/*") ? { startsWith: query.media_type.slice(0, -1) } : query.media_type;

        const after = query.cursor ? CursorUtils.decode(query.cursor, ["created_at", "uuid"]) : null;
        const page = query.page ?? 1;
        const [total, rows] = await Promise.all([
            this.prisma.file.count({ where }),
            this.prisma.file.findMany({
                where: after ? { AND: [where, { OR: [{ createdAt: { lt: new Date(after.created_at) } }, { createdAt: new Date(after.created_at), uuid: { lt: after.uuid } }] }] } : where,
                include: { library: true, ...(include.has("attachments") ? { attachments: true } : {}) },
                orderBy: [{ createdAt: "desc" }, { uuid: "desc" }],
                ...(after ? {} : { skip: (page - 1) * query.limit }),
                take: query.limit + 1,
            }),
        ]);
        const kept = rows.slice(0, query.limit);
        const last = kept.at(-1);
        const cursorMode = query.cursor !== undefined;

        return {
            data: await Semaphore.map(kept, 8, (file) => this.withExtras(library, file, include)),
            total,
            page: cursorMode ? 1 : page,
            limit: query.limit,
            cursorMode,
            nextCursor: cursorMode && rows.length > query.limit && last ? CursorUtils.encode({ created_at: last.createdAt.toISOString(), uuid: last.uuid }) : null,
        };
    }

    /**
     * Reads a file.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @param includeParam - The extras asked for.
     * @returns The file.
     */
    public async get(identity: Identity, uuid: string, includeParam?: string | string[]): Promise<Record<string, unknown>> {
        const file = await this.find(identity, uuid);
        const include = FilesService.include(includeParam);
        const library = include.has("renditions") ? await this.resolver.openRow(file.library) : null;

        return await this.withExtras(library, file, include);
    }

    /**
     * Changes the name, folder or metadata of a file, and publishes
     * `file_updated` with only what changed.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @param body - The changes.
     * @returns The file.
     */
    public async update(identity: Identity, uuid: string, body: z.infer<typeof FileUpdateSchema>): Promise<Record<string, unknown>> {
        const file = await this.find(identity, uuid);
        const saved = await this.applyChanges(file, body);

        this.audit.record({ subject: identity.subject, action: "update_file", target: LibraryNames.path(file.library), targetUuid: uuid, result: "ok" });

        return this.view(saved);
    }

    /**
     * Deletes a file, at the provider too.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     */
    public async delete(identity: Identity, uuid: string): Promise<void> {
        const file = await this.find(identity, uuid);
        const library = await this.resolver.openRow(file.library);

        await library.provider.remove(library.context, file.providerRef);
        await this.state.forget(file);

        this.audit.record({ subject: identity.subject, action: "delete_file", target: LibraryNames.path(file.library), targetUuid: uuid, result: "ok" });
    }

    /**
     * Reads the state of a file again at its provider, with one call.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @returns The file as it is now; 404 when the provider no longer has it.
     */
    public async refresh(identity: Identity, uuid: string): Promise<Record<string, unknown>> {
        const file = await this.find(identity, uuid);
        const library = await this.resolver.openRow(file.library);
        const outcome = await this.state.apply(library, file, await library.provider.stat(library.context, file.providerRef));

        if (outcome === "gone") throw ProblemError.notFound("File");

        return this.view(await this.prisma.file.findUniqueOrThrow({ where: { id: file.id }, include: { library: true } }));
    }

    /**
     * Reads several files at once.
     *
     * @param identity - The caller.
     * @param body - The files and the extras.
     * @returns The files found and the ones that were not.
     */
    public async batchGet(identity: Identity, body: z.infer<typeof BatchGetSchema>): Promise<Record<string, unknown>> {
        const include = new Set<Include>(body.include ?? []);
        const rows = (await this.prisma.file.findMany({ where: { uuid: { in: body.uuids } }, include: { library: true, ...(include.has("attachments") ? { attachments: true } : {}) } }))
            .filter((file) => LibraryAccess.allows(identity, file.library));
        const libraries = new Map<bigint, OpenLibrary>();

        if (include.has("renditions")) {
            for (const file of rows) if (!libraries.has(file.libraryId)) libraries.set(file.libraryId, await this.resolver.openRow(file.library));
        }

        const found = new Set(rows.map((file) => file.uuid));
        const items = await Semaphore.map(rows, 8, (file) => this.withExtras(libraries.get(file.libraryId) ?? null, file, include));

        return { items, not_found: body.uuids.filter((uuid) => !found.has(uuid)) };
    }

    /**
     * Changes several files. Up to {@link BATCH_SYNC_LIMIT} inside the call;
     * more become a task.
     *
     * @param identity - The caller.
     * @param body - The changes.
     * @returns The result of each one, or the task.
     */
    public async batchUpdate(identity: Identity, body: z.infer<typeof BatchUpdateSchema>): Promise<{ status: 200 | 202; body: Record<string, unknown> }> {
        if (body.items.length > BATCH_SYNC_LIMIT) {
            const task = await runTransaction(async () => {
                const created = await this.tasks.create("batch_update", identity.subject, null, body.items.length);

                await this.tasks.enqueue(ProcessType.BATCH_UPDATE, { taskUuid: created.uuid, subject: identity.subject, libraries: FilesService.librariesOf(identity), items: body.items });

                return created;
            });

            return { status: 202, body: TasksService.toApi(task) };
        }

        return { status: 200, body: { results: await this.updateMany(identity, body.items) } };
    }

    /**
     * Deletes several files. Up to {@link BATCH_SYNC_LIMIT} inside the call; more
     * become a task. The provider's batch deletion is used when it has one.
     *
     * @param identity - The caller.
     * @param body - The files.
     * @returns The result of each one, or the task.
     */
    public async batchDelete(identity: Identity, body: z.infer<typeof BatchDeleteSchema>): Promise<{ status: 200 | 202; body: Record<string, unknown> }> {
        if (body.uuids.length > BATCH_SYNC_LIMIT) {
            const task = await runTransaction(async () => {
                const created = await this.tasks.create("batch_delete", identity.subject, null, body.uuids.length);

                await this.tasks.enqueue(ProcessType.BATCH_DELETE, { taskUuid: created.uuid, subject: identity.subject, libraries: FilesService.librariesOf(identity), uuids: body.uuids });

                return created;
            });

            return { status: 202, body: TasksService.toApi(task) };
        }

        return { status: 200, body: { results: await this.deleteMany(identity, body.uuids) } };
    }

    /**
     * Changes several files; used by the API and by the batch task.
     *
     * @param identity - The caller.
     * @param items - The changes.
     * @returns The result of each one.
     */
    public async updateMany(identity: Identity, items: readonly { uuid: string; changes: Record<string, unknown> }[]): Promise<{ uuid: string; status: string; code?: string }[]> {
        const rows = await this.prisma.file.findMany({ where: { uuid: { in: items.map((item) => item.uuid) } }, include: { library: true } });
        const byUuid = new Map(rows.map((file) => [file.uuid, file]));
        const results: { uuid: string; status: string; code?: string }[] = [];

        for (const item of items) {
            const file = byUuid.get(item.uuid);

            if (!file || !LibraryAccess.allows(identity, file.library)) {
                results.push({ uuid: item.uuid, status: "not_found" });
                continue;
            }

            await this.applyChanges(file, item.changes as z.infer<typeof FileUpdateSchema>);
            results.push({ uuid: item.uuid, status: "updated" });
        }

        this.audit.record({ subject: identity.subject, action: "batch_update_files", target: "files", result: "ok" });

        return results;
    }

    /**
     * Deletes several files; used by the API and by the batch task.
     *
     * @param identity - The caller.
     * @param uuids - The files.
     * @returns The result of each one.
     */
    public async deleteMany(identity: Identity, uuids: readonly string[]): Promise<{ uuid: string; status: string; code?: string }[]> {
        const rows = (await this.prisma.file.findMany({ where: { uuid: { in: [...uuids] } }, include: { library: true } }))
            .filter((file) => LibraryAccess.allows(identity, file.library));
        const byLibrary = new Map<bigint, FileWithLibrary[]>();
        const results = new Map<string, { uuid: string; status: string; code?: string }>(uuids.map((uuid) => [uuid, { uuid, status: "not_found" }]));

        for (const file of rows) byLibrary.set(file.libraryId, [...(byLibrary.get(file.libraryId) ?? []), file]);

        for (const files of byLibrary.values()) {
            const library = await this.resolver.openRow(files[0]!.library);

            try {
                await library.provider.removeMany(library.context, files.map((file) => file.providerRef));

                for (const file of files) {
                    await this.state.forget(file);
                    results.set(file.uuid, { uuid: file.uuid, status: "deleted" });
                }
            } catch (error) {
                for (const file of files) results.set(file.uuid, { uuid: file.uuid, status: "rejected", code: error instanceof ProblemError ? error.code : "provider_error" });
            }
        }

        this.audit.record({ subject: identity.subject, action: "batch_delete_files", target: "files", result: "ok" });

        return [...results.values()];
    }

    /**
     * Finds a file the identity may see.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @returns The file with its library.
     */
    public async find(identity: Identity, uuid: string): Promise<FileWithLibrary> {
        const file = await activeClient().file.findUnique({ where: { uuid }, include: { library: true } });

        if (!file || !LibraryAccess.allows(identity, file.library)) throw ProblemError.notFound("File");

        return file;
    }

    /**
     * Saves the changes of a file and publishes `file_updated` with only what
     * really changed.
     *
     * @param file - The file.
     * @param body - The changes.
     * @returns The file as saved.
     */
    private async applyChanges(file: FileWithLibrary, body: z.infer<typeof FileUpdateSchema>): Promise<FileWithLibrary> {
        const data: Prisma.FileUpdateInput = {};
        const changes: Record<string, unknown> = {};

        if (body.name !== undefined && body.name !== file.name) {
            data.name = body.name;
            changes.name = body.name;
        }

        if (body.folder !== undefined && body.folder !== file.folder) {
            data.folder = body.folder;
            changes.folder = body.folder;
        }

        if (body.metadata !== undefined && JSON.stringify(body.metadata) !== JSON.stringify(file.metadata)) {
            data.metadata = body.metadata;
            changes.metadata = body.metadata;
        }

        if (Object.keys(data).length === 0) return file;

        return await runTransaction(async (tx) => {
            if (body.folder) await tx.folder.createMany({ data: [{ libraryId: file.libraryId, path: body.folder }], skipDuplicates: true });

            const saved = await tx.file.update({ where: { id: file.id }, data, include: { library: true } });

            await this.outbox.record([{ name: "file_updated", body: { file: FileMapper.reference(saved), changes } }]);

            return saved;
        });
    }

    /**
     * A file with the extras asked for.
     *
     * @param library - The open library, needed for renditions.
     * @param file - The file, with its attachments when asked for.
     * @param include - The extras.
     * @returns The file as the API answers it.
     */
    private async withExtras(library: OpenLibrary | null, file: FileWithLibrary & { attachments?: Prisma.AttachmentGetPayload<object>[] }, include: ReadonlySet<Include>): Promise<Record<string, unknown>> {
        const renditions = include.has("renditions") && library
            ? await library.provider.renditions(library.context, file.providerRef, file.mediaType, file.sizeBytes === null ? null : Number(file.sizeBytes))
            : undefined;
        const attachments = include.has("attachments")
            ? file.attachments ?? await this.prisma.attachment.findMany({ where: { fileId: file.id }, orderBy: [{ kind: "asc" }, { key: "asc" }] })
            : undefined;

        return this.view(file, { renditions, attachments });
    }

    /**
     * A file as the API answers it, with the block of its provider.
     *
     * @param file - The file row with its library.
     * @param extras - Renditions and attachments, when asked for.
     * @returns The file.
     */
    public view(file: FileWithLibrary, extras: { renditions?: Rendition[]; attachments?: Prisma.AttachmentGetPayload<object>[] } = {}): Record<string, unknown> {
        return FileMapper.toApi(file, this.providers.find(file.library.provider), extras);
    }

    /**
     * The extras asked for in `include`.
     *
     * @param value - The parameter, comma-separated or repeated.
     * @returns The extras.
     */
    private static include(value: string | string[] | undefined): Set<Include> {
        const items = (Array.isArray(value) ? value : value ? [value] : []).flatMap((one) => one.split(",")).map((one) => one.trim()).filter(Boolean);
        const unknown = items.filter((one) => one !== "renditions" && one !== "attachments");

        if (unknown.length > 0) throw ProblemError.invalid(`include accepts renditions and attachments, not ${unknown.join(", ")}.`);

        return new Set(items as Include[]);
    }

    /**
     * The libraries of an identity, as a task keeps them.
     *
     * @param identity - The caller.
     * @returns Every library, or the list.
     */
    private static librariesOf(identity: Identity): "*" | string[] {
        return identity.libraries === "*" ? "*" : [...identity.libraries];
    }
}
