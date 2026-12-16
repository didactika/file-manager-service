import { z } from "zod";
import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma, ProcessType } from "@prisma/client";
import { randomUUID } from "node:crypto";
import DatabaseClock from "../../database/database-clock";
import { PrismaService } from "../../database/prisma.service";
import { activeClient, runTransaction } from "../../database/transaction-context";
import { ProblemError } from "../../shared/http/problem.error";
import { AddressGuard } from "../../shared/utils/address-guard";
import CursorUtils from "../../shared/utils/cursor.utils";
import JsonEquality from "../../shared/utils/json-equality.utils";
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
import { FileNameSearch } from "./file-name-search";
import { FileStateService } from "./file-state.service";
import { ProviderCleanup } from "./provider-cleanup";
import { RenditionsCache } from "./renditions-cache";
import { FileCursorSchema } from "../../shared/http/api.schemas";
import type { BatchDeleteSchema, BatchGetSchema, BatchUpdateSchema, FileCreateSchema, FileListQuerySchema, FileUpdateSchema } from "../../shared/http/api.schemas";
import type { Identity } from "../../types/auth/identity.types";
import type { NewObject, Rendition, ReservedObject, UploadGrant } from "../../types/providers/provider.types";
import type { PageSlice } from "../../types/http/hal.types";
import type { LibraryName } from "../../types/libraries/libraries.types";
import type { CreatedForUpload } from "../../types/uploads/uploads.types";
import type { ScheduledCleanup } from "../../types/files/provider-cleanup.types";

/** Batches up to this size are done inside the call; larger ones become a task. */
export const BATCH_SYNC_LIMIT = 100;

/** What a file not reserved at its provider yet is kept under. */
const PLACEHOLDER_PREFIX = "reserved:";

/**
 * Files: create them and hand out the upload grant, read, list, change, delete
 * and refresh them, one by one and in batches.
 */
@Injectable()
export class FilesService {
    private readonly logger = new Logger(FilesService.name);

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
        private readonly renditions: RenditionsCache,
        private readonly cleanup: ProviderCleanup,
        private readonly names: FileNameSearch,
    ) {
        this.guard = new AddressGuard(config.getOrThrow<string[]>("SOURCE_URL_ALLOWED_HOSTS"), config.getOrThrow<boolean>("ALLOW_PRIVATE_NETWORKS"));
    }

    /**
     * Creates a file and hands out the permission to upload its content, or asks
     * the provider to copy it from an address.
     *
     * The row of the file is written first, before anything exists at the
     * provider, with the check of its upload already queued; then the provider
     * reserves the file, and a job that removes what it reserved is queued at
     * once, due after {@link ProviderCleanup.RESERVATION_MS}; then the row is
     * finished and that job cancelled, in one transaction. A failure after the
     * provider reserved removes what it reserved and the row, and leaves the
     * removal to the job when it fails too; a process that stops half way
     * leaves a row the check of its upload removes, and an object at the
     * provider the job removes.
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

        let upload: UploadGrant | null = null;
        const file = await this.reserveAndRecord(library, object, body, async (reserved, expiresAt) => {
            if (body.source_url) {
                await library.provider.copyFrom(library.context, reserved.providerRef, body.source_url);

                return { protocol: "copy", proxyToken: null };
            }

            if (library.provider.can("direct_upload")) {
                upload = await library.provider.uploadGrant(library.context, reserved.providerRef, object, expiresAt);

                return { protocol: upload.protocol, proxyToken: null };
            }

            const proxyToken = HashUtils.token();

            upload = { protocol: "put", url: `${this.config.getOrThrow<string>("PUBLIC_BASE_URL")}/v1/uploads/${proxyToken}`, headers: { "content-type": body.media_type }, expiresAt };

            return { protocol: "put", proxyToken };
        });
        const granted = upload as UploadGrant | null;

        this.audit.record({ subject: identity.subject, action: "create_file", target: LibraryNames.path(libraryName), targetUuid: uuid, result: "ok" });

        return {
            file: this.view(file),
            upload: granted ? { protocol: granted.protocol, url: granted.url, headers: granted.headers, expires_at: granted.expiresAt.toISOString() } : null,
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
        const file = await this.reserveAndRecord(library, { uuid, name: fields.name, mediaType: fields.media_type, folder: fields.folder ?? null }, fields, async () => ({ protocol: "multipart", proxyToken: null }));

        this.audit.record({ subject: identity.subject, action: "create_file", target: LibraryNames.path(libraryName), targetUuid: uuid, result: "ok" });

        return { library, file };
    }

    /**
     * Reserves a new file: its row first, then the provider, then the rest of
     * the row with its upload and `file_created`; on a failure after the
     * provider reserved, undoes both.
     *
     * @param library - The open library.
     * @param object - The file to reserve.
     * @param fields - The file as asked for.
     * @param prepare - How the content arrives, once the provider reserved: the protocol and the token of an upload through the service.
     * @returns The file with its library.
     */
    private async reserveAndRecord(library: OpenLibrary, object: NewObject, fields: NewFileFields, prepare: (reserved: ReservedObject, expiresAt: Date) => Promise<{ protocol: string; proxyToken: string | null }>): Promise<FileWithLibrary> {
        const placeholder = await this.reserveRow(library, object.uuid, fields);
        let reserved: ReservedObject | null = null;
        let cleanup: ScheduledCleanup | null = null;

        try {
            reserved = await library.provider.reserve(library.context, object);
            cleanup = await this.cleanup.guardReservation(placeholder, reserved.providerRef);

            const expiresAt = await DatabaseClock.after(this.config.getOrThrow<number>("UPLOAD_GRANT_SECONDS") * 1000, this.prisma);
            const how = await prepare(reserved, expiresAt);

            return await this.finishRow(library, placeholder, reserved, how.protocol, how.proxyToken, expiresAt, cleanup);
        } catch (error) {
            await this.undoReservation(library, placeholder, reserved, cleanup);

            throw error;
        }
    }

    /**
     * Writes the row of a new file before the provider knows it: pending its
     * upload, under a placeholder of where the provider will keep it, with the
     * check of its upload queued, which removes the row if nothing finishes it.
     * Nothing is published yet.
     *
     * @param library - The open library.
     * @param uuid - The `uuid` of the file.
     * @param fields - The file.
     * @returns The row.
     */
    private async reserveRow(library: OpenLibrary, uuid: string, fields: NewFileFields): Promise<FileWithLibrary> {
        return await runTransaction(async (tx) => {
            const now = await DatabaseClock.now();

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
                    providerRef: FilesService.placeholderOf(uuid),
                    expiresAt: new Date(now.getTime() + this.config.getOrThrow<number>("UPLOAD_VERIFICATION_MAX_HOURS") * 3_600_000),
                },
                include: { library: true },
            });

            await this.queue.enqueue(ProcessType.UPLOAD_VERIFICATION, { fileUuid: uuid, since: now.toISOString() }, { delayMs: this.config.getOrThrow<number>("UPLOAD_VERIFICATION_INTERVAL_MS") });

            return created;
        });
    }

    /**
     * Finishes the row of a new file once the provider reserved it: where the
     * provider keeps it, its upload and `file_created`, in one transaction.
     *
     * @param library - The open library.
     * @param file - The row written before the provider.
     * @param reserved - What the provider reserved.
     * @param protocol - How the content arrives.
     * @param proxyToken - The token of an upload through the service, if any.
     * @param expiresAt - When the upload expires.
     * @param cleanup - The job that removes what the provider reserved if the row is never finished, cancelled with it.
     * @returns The file with its library.
     */
    private async finishRow(library: OpenLibrary, file: FileWithLibrary, reserved: ReservedObject, protocol: string, proxyToken: string | null, expiresAt: Date, cleanup: ScheduledCleanup): Promise<FileWithLibrary> {
        return await runTransaction(async (tx) => {
            const saved = await tx.file.update({
                where: { id: file.id },
                data: { providerRef: reserved.providerRef, providerData: (reserved.providerData ?? {}) as object },
                include: { library: true },
            });

            await tx.upload.create({ data: { fileId: file.id, protocol, tokenHash: proxyToken ? HashUtils.sha256(proxyToken) : null, expiresAt } });
            await tx.deletedRecord.deleteMany({ where: { modelName: "file", key: FileStateService.markKey(library.row.id, reserved.providerRef) } });
            await this.outbox.record([{ name: "file_created", body: { file: FileMapper.sheet(saved) } }]);
            await this.cleanup.cancel([cleanup], "the file was finished");

            return saved;
        });
    }

    /**
     * Undoes a reservation that could not be finished: what the provider
     * reserved, then the row. Neither failure hides the one that caused the
     * undoing; both are written to the log. What the provider reserved and
     * could not be removed now is removed by its cleanup job, which is
     * cancelled only when the removal here works; the check of the upload
     * removes a row left behind.
     *
     * @param library - The open library.
     * @param file - The row written before the provider.
     * @param reserved - What the provider reserved, when it did.
     * @param cleanup - The job that removes it otherwise, when it was queued.
     */
    private async undoReservation(library: OpenLibrary, file: FileWithLibrary, reserved: ReservedObject | null, cleanup: ScheduledCleanup | null): Promise<void> {
        if (reserved) {
            try {
                await library.provider.remove(library.context, reserved.providerRef);

                if (cleanup) await this.cleanup.cancel([cleanup], "removed by the creation that failed");
            } catch (error) {
                this.logger.error(`Could not remove what ${library.provider.name} reserved for the file ${file.uuid} that could not be created${cleanup ? "; its cleanup job will" : ""}: ${error instanceof Error ? error.message : String(error)}`);
            }
        }

        await this.prisma.file.deleteMany({ where: { id: file.id } }).catch((error: unknown) => {
            this.logger.error(`Could not remove the row of the file ${file.uuid} that could not be created; the check of its upload will: ${error instanceof Error ? error.message : String(error)}`);
        });
    }

    /**
     * The placeholder of where the provider keeps a file it has not reserved yet.
     *
     * @param uuid - The `uuid` of the file.
     * @returns The placeholder.
     */
    public static placeholderOf(uuid: string): string {
        return `${PLACEHOLDER_PREFIX}${uuid}`;
    }

    /**
     * Whether a file has not been reserved at its provider yet.
     *
     * @param file - The file.
     * @returns Whether it has not.
     */
    public static isPlaceholder(file: Pick<FileWithLibrary, "providerRef">): boolean {
        return file.providerRef.startsWith(PLACEHOLDER_PREFIX);
    }

    /**
     * One page of the files of a library, newest first. Filters: uuids (any of
     * them), folder (exact), status (exact), media type (exact or `type/*`),
     * `q` (the name contains it, whatever the case, which a trigram index
     * serves; or starts with it, where the index could not be built, see
     * {@link FileNameSearch}; or it is the uuid of the file or its id at the
     * provider) and the last change.
     *
     * Read by key, newest first, unless a `page` is asked for: the first page
     * and each one after it continue from the last file of the one before, so
     * a long list costs the same at its end as at its start. The renditions of
     * each file come from what its row keeps; only those older than
     * `RENDITIONS_CACHE_SECONDS` are asked of the provider again.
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
                await this.names.condition(query.q),
                { providerRef: query.q },
                ...(z.uuid().safeParse(query.q).success ? [{ uuid: query.q.toLowerCase() }] : []),
            ];
        }
        if (query.updated_since) where.updatedAt = { gte: new Date(query.updated_since) };
        if (query.media_type) where.mediaType = query.media_type.endsWith("/*") ? { startsWith: query.media_type.slice(0, -1) } : query.media_type;

        const after = query.cursor ? CursorUtils.decode(query.cursor, FileCursorSchema) : null;
        const cursorMode = query.page === undefined;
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
        const now = await DatabaseClock.now(this.prisma);

        return {
            data: await Semaphore.map(kept, 8, (file) => this.withExtras(library, file, include, now)),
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

        return await this.withExtras(library, file, include, await DatabaseClock.now(this.prisma));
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
     * Deletes a file: here first, with `file_deleted` and the job that removes
     * its content at the provider, in one transaction; then at the provider,
     * at once. A call that loses the race with another deletion of the same
     * file answers 410, as a later call would, and publishes nothing. When the provider removes it, the job is cancelled; when it
     * fails, or the process stops before, the job removes it later and tries
     * again until the provider confirms, so nothing is left at the provider
     * and nothing waits for a synchronisation.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     */
    public async delete(identity: Identity, uuid: string): Promise<void> {
        const file = await this.find(identity, uuid);
        const library = await this.resolver.openRow(file.library);
        const jobs = await runTransaction(async () => {
            if (!(await this.state.forget(file))) throw ProblemError.gone("file_deleted", "deleted", "The file was deleted.");

            return FilesService.isPlaceholder(file) ? [] : await this.cleanup.scheduleDeletions([file]);
        });

        this.audit.record({ subject: identity.subject, action: "delete_file", target: LibraryNames.path(file.library), targetUuid: uuid, result: "ok" });

        await this.removeAtProvider(library, [file], jobs);
    }

    /**
     * Removes at their provider files already deleted here, and cancels the
     * jobs that would otherwise do it. A failure is left to those jobs, and
     * written to the log.
     *
     * @param library - The open library.
     * @param files - The files, deleted here.
     * @param jobs - Their removal jobs.
     */
    private async removeAtProvider(library: OpenLibrary, files: readonly FileWithLibrary[], jobs: readonly ScheduledCleanup[]): Promise<void> {
        if (jobs.length === 0) return;

        try {
            await library.provider.removeMany(library.context, jobs.map((job) => job.details.providerRef));
        } catch (error) {
            this.logger.warn(`${library.provider.name} could not remove ${files.length} deleted file(s) now; their removal jobs will: ${error instanceof Error ? error.message : String(error)}`);

            return;
        }

        await this.cleanup.cancel(jobs, "removed at once").catch((error: unknown) => {
            this.logger.warn(`Could not cancel ${jobs.length} removal job(s) of files already removed; they will find nothing to remove: ${error instanceof Error ? error.message : String(error)}`);
        });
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

        if (FilesService.isPlaceholder(file)) return this.view(file);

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
        const now = await DatabaseClock.now(this.prisma);
        const items = await Semaphore.map(rows, 8, (file) => this.withExtras(libraries.get(file.libraryId) ?? null, file, include, now));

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
                const created = await this.tasks.create("batch_update", identity.subject, null, body.items.length, TasksService.accessOf(identity));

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
                const created = await this.tasks.create("batch_delete", identity.subject, null, body.uuids.length, TasksService.accessOf(identity));

                await this.tasks.enqueue(ProcessType.BATCH_DELETE, { taskUuid: created.uuid, subject: identity.subject, libraries: FilesService.librariesOf(identity), uuids: body.uuids });

                return created;
            });

            return { status: 202, body: TasksService.toApi(task) };
        }

        return { status: 200, body: { results: await this.deleteMany(identity, body.uuids) } };
    }

    /**
     * Changes several files in one transaction; used by the API and, chunk by
     * chunk, by the batch task.
     *
     * @param identity - The caller.
     * @param items - The changes.
     * @returns The result of each one.
     */
    public async updateMany(identity: Identity, items: readonly { uuid: string; changes: Record<string, unknown> }[]): Promise<{ uuid: string; status: string; code?: string }[]> {
        const results = await runTransaction(async (tx) => {
            const rows = await tx.file.findMany({ where: { uuid: { in: items.map((item) => item.uuid) } }, include: { library: true } });
            const byUuid = new Map(rows.map((file) => [file.uuid, file]));
            const done: { uuid: string; status: string; code?: string }[] = [];

            for (const item of items) {
                const file = byUuid.get(item.uuid);

                if (!file || !LibraryAccess.allows(identity, file.library)) {
                    done.push({ uuid: item.uuid, status: "not_found" });
                    continue;
                }

                await this.applyChanges(file, item.changes as z.infer<typeof FileUpdateSchema>);
                done.push({ uuid: item.uuid, status: "updated" });
            }

            return done;
        }, { timeout: 60_000 });

        this.audit.record({ subject: identity.subject, action: "batch_update_files", target: "files", result: "ok" });

        return results;
    }

    /**
     * Deletes several files; used by the API and by the batch task. A file
     * another call deleted first is `not_found`: it is deleted once.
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
            const { removed, jobs } = await runTransaction(async () => {
                const gone = await this.state.forgetMany(files);

                return { removed: gone, jobs: await this.cleanup.scheduleDeletions(gone.filter((file) => !FilesService.isPlaceholder(file))) };
            }, { timeout: 60_000 });

            for (const file of removed) results.set(file.uuid, { uuid: file.uuid, status: "deleted" });

            await this.removeAtProvider(library, removed, jobs);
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
     * @throws ProblemError 404 when it never existed or may not be seen, 410 `file_deleted` while the mark of its deletion lasts.
     */
    public async find(identity: Identity, uuid: string): Promise<FileWithLibrary> {
        const file = await activeClient().file.findUnique({ where: { uuid }, include: { library: true } });

        if (file && LibraryAccess.allows(identity, file.library)) return file;
        if (!file && await FileStateService.wasDeleted(uuid)) throw ProblemError.gone("file_deleted", "deleted", "The file was deleted.");

        throw ProblemError.notFound("File");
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

        if (body.metadata !== undefined && !JsonEquality.same(body.metadata, file.metadata)) {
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
     * A file with the extras asked for. Renditions are told only of a file
     * whose content is available, from what its row keeps while it is fresh.
     *
     * @param library - The open library, needed for renditions.
     * @param file - The file, with its attachments when asked for.
     * @param include - The extras.
     * @param now - The time now, by the database, to judge the age of what the row keeps.
     * @returns The file as the API answers it.
     */
    private async withExtras(library: OpenLibrary | null, file: FileWithLibrary & { attachments?: Prisma.AttachmentGetPayload<object>[] }, include: ReadonlySet<Include>, now: Date): Promise<Record<string, unknown>> {
        const renditions = include.has("renditions") && library
            ? file.status === "available" ? await this.renditions.of(library, file, now) : []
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
