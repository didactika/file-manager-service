import { Injectable } from "@nestjs/common";
import { Prisma, type LibraryCredential, type Task } from "@prisma/client";
import { z } from "zod";
import DatabaseClock from "../../database/database-clock";
import { PrismaService } from "../../database/prisma.service";
import { runTransaction } from "../../database/transaction-context";
import { ProblemError } from "../../shared/http/problem.error";
import { AuditService } from "../audit/audit.service";
import LibraryAccess from "../auth/library-access";
import { EventOutbox } from "../events/event-outbox";
import FileMapper from "../files/file.mapper";
import ProviderBlock from "../providers/core/provider-block";
import { ProviderRegistry } from "../providers/core/provider-registry";
import { SecretStore } from "../secrets/secret-store.service";
import { TasksService } from "../tasks/tasks.service";
import LibraryNames from "./library-names";
import { LibraryResolver } from "./library.resolver";
import type { CredentialsWriteSchema, LibraryRegistrationSchema, LibraryUpdateSchema } from "../../shared/http/api.schemas";
import type { Identity } from "../../types/auth/identity.types";
import type { LibraryName, LibraryWithCredentials, NewLibrary } from "../../types/libraries/libraries.types";

/**
 * Libraries: register, read, change and remove them, set their credentials and
 * ask for a synchronisation with their provider.
 */
@Injectable()
export class LibrariesService {
    public constructor(
        private readonly prisma: PrismaService,
        private readonly providers: ProviderRegistry,
        private readonly resolver: LibraryResolver,
        private readonly secrets: SecretStore,
        private readonly outbox: EventOutbox,
        private readonly audit: AuditService,
        private readonly tasks: TasksService,
    ) {}

    /**
     * The libraries the identity may see, of every provider or of one.
     *
     * @param identity - The caller.
     * @param provider - The provider, to keep only its libraries.
     * @returns The libraries, by provider and by what identifies them there.
     * @throws ProblemError 404 when the provider is not turned on and has no library.
     */
    public async list(identity: Identity, provider?: string): Promise<Record<string, unknown>[]> {
        const rows = await this.prisma.library.findMany({
            where: provider === undefined ? {} : { provider },
            include: { credentials: true },
            orderBy: [{ provider: "asc" }, { externalId: "asc" }],
        });

        if (provider !== undefined && rows.length === 0 && !this.providers.find(provider)) throw ProblemError.notFound("Provider");

        return rows.filter((row) => LibraryAccess.allows(identity, row)).map((row) => this.toApi(row));
    }

    /**
     * Reads a library.
     *
     * @param identity - The caller.
     * @param library - The library.
     * @returns The library.
     */
    public async get(identity: Identity, library: LibraryName): Promise<Record<string, unknown>> {
        const row = await this.resolver.find(identity, library);

        return this.toApi({ ...row, credentials: await this.prisma.libraryCredential.findMany({ where: { libraryId: row.id } }) });
    }

    /**
     * Registers a library of a provider from the body of a request: its name
     * and the block of the provider, which says where the library is.
     *
     * @param identity - The caller.
     * @param name - The provider.
     * @param body - The library.
     * @returns The library.
     * @throws ProblemError 400 when the block is missing, does not say where the library is or has fields its provider does not know.
     */
    public async register(identity: Identity, name: string, body: z.infer<typeof LibraryRegistrationSchema>): Promise<Record<string, unknown>> {
        const provider = this.providers.get(name);
        const block = ProviderBlock.read(provider, body, ["name"]);

        if (!block) throw ProblemError.invalid(`${provider.terms.block} is required: it says where the library is at the provider.`);

        const place = ProviderBlock.place(provider, block);

        if (place.externalId === undefined) throw ProblemError.invalid(`${provider.terms.block}.${provider.terms.library} is required.`);

        return await this.create(identity, { provider: provider.name, externalId: place.externalId, name: body.name, settings: place.settings });
    }

    /**
     * Registers a library. A provider that needs no credentials is checked at
     * once; the others are checked when their credentials are set.
     *
     * @param identity - The caller.
     * @param library - The library.
     * @returns The library.
     * @throws ProblemError 404 when the identity may not see the library it names, 409 `library_exists` when it is already registered, also by a registration that raced with this one.
     */
    public async create(identity: Identity, library: NewLibrary): Promise<Record<string, unknown>> {
        const provider = this.providers.get(library.provider);
        const settings = ProviderBlock.settings(provider, library.settings);

        LibraryAccess.require(identity, library);

        const existing = await this.prisma.library.findUnique({ where: { provider_externalId: { provider: library.provider, externalId: library.externalId } } });

        if (existing) throw LibrariesService.exists();

        if (provider.credentialNames.length === 0) {
            await provider.verifyLibrary({ externalId: library.externalId, settings, credentials: {} });
        }

        const row = await runTransaction(async (tx) => {
            const created = await tx.library.create({ data: { provider: library.provider, externalId: library.externalId, name: library.name, settings: settings as object } });

            await this.outbox.record([{ name: "library_registered", body: { library: { ...FileMapper.library(created), name: created.name, capabilities: [...provider.capabilitiesOf(settings, new Set())] } } }]);

            return created;
        }).catch((error: unknown) => {
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw LibrariesService.exists();

            throw error;
        });

        this.audit.record({ subject: identity.subject, action: "register_library", target: LibraryNames.path(library), result: "ok" });

        return this.toApi({ ...row, credentials: [] });
    }

    /**
     * Changes the name of a library, the settings in the block of its
     * provider, or both. Where the library is at the provider never changes.
     *
     * @param identity - The caller.
     * @param library - The library.
     * @param body - The changes.
     * @returns The library.
     * @throws ProblemError 400 when there is nothing to change, 422 `library_place_fixed` when the block names another place.
     */
    public async update(identity: Identity, library: LibraryName, body: z.infer<typeof LibraryUpdateSchema>): Promise<Record<string, unknown>> {
        const row = await this.resolver.find(identity, library);
        const provider = this.providers.get(row.provider);
        const block = ProviderBlock.read(provider, body, ["name"]);

        if (body.name === undefined && block === undefined) throw ProblemError.invalid("nothing to change");

        const place = block ? ProviderBlock.place(provider, block) : null;

        if (place?.externalId !== undefined && place.externalId !== row.externalId) {
            throw ProblemError.unprocessable("library_place_fixed", `${provider.terms.block}.${provider.terms.library} cannot change: register another library instead.`);
        }

        const settings = place ? ProviderBlock.settings(provider, place.settings) : undefined;
        const updated = await runTransaction(async (tx) => {
            const saved = await tx.library.update({ where: { id: row.id }, data: { ...(body.name !== undefined ? { name: body.name } : {}), ...(settings ? { settings: settings as object } : {}) } });

            if (body.name !== undefined && body.name !== row.name) {
                await this.outbox.record([{ name: "library_updated", body: { library: FileMapper.library(saved), changes: { name: saved.name } } }]);
            }

            return saved;
        });

        this.audit.record({ subject: identity.subject, action: "update_library", target: LibraryNames.path(row), result: "ok" });

        return this.toApi({ ...updated, credentials: await this.prisma.libraryCredential.findMany({ where: { libraryId: row.id } }) });
    }

    /**
     * Removes a library from the service. Its content stays at the provider.
     *
     * @param identity - The caller.
     * @param library - The library.
     */
    public async remove(identity: Identity, library: LibraryName): Promise<void> {
        const row = await this.resolver.find(identity, library);

        await runTransaction(async (tx) => {
            await tx.library.delete({ where: { id: row.id } });
            await this.outbox.record([{ name: "library_removed", body: { library: FileMapper.library(row) } }]);
        });

        this.audit.record({ subject: identity.subject, action: "remove_library", target: LibraryNames.path(row), result: "ok" });
    }

    /**
     * Sets or rotates the credentials of a library, and checks that they open it
     * before keeping them. The values are never returned.
     *
     * @param identity - The caller.
     * @param library - The library.
     * @param body - The credentials, by name: a value or `secret:<name>`.
     * @returns What can be known about the credentials.
     */
    public async setCredentials(identity: Identity, library: LibraryName, body: z.infer<typeof CredentialsWriteSchema>): Promise<Record<string, unknown>> {
        const row = await this.resolver.find(identity, library);
        const provider = this.providers.get(row.provider);
        const known = new Set([...provider.credentialNames, ...provider.optionalCredentialNames]);
        const unknown = Object.keys(body.credentials).filter((name) => !known.has(name));

        if (unknown.length > 0) throw ProblemError.invalid(`unknown credentials: ${unknown.join(", ")}.`);

        const current = await this.prisma.libraryCredential.findMany({ where: { libraryId: row.id } });
        const missing = provider.credentialNames.filter((name) => !(name in body.credentials) && !current.some((one) => one.name === name));

        if (missing.length > 0) throw ProblemError.invalid(`missing credentials: ${missing.join(", ")}.`);

        const resolved: Record<string, string> = {};

        for (const [name, value] of Object.entries(body.credentials)) {
            const reference = SecretStore.referenceOf(value);

            resolved[name] = reference ? await this.secrets.resolve(reference) : value;
        }

        const open = await this.resolver.openRow(row);
        const before = [...provider.capabilitiesOf(open.row.settings as Record<string, unknown>, new Set(current.map((one) => one.name)))];
        const after = [...provider.capabilitiesOf(open.row.settings as Record<string, unknown>, new Set([...current.map((one) => one.name), ...Object.keys(body.credentials)]))];

        await provider.verifyLibrary({ ...open.context, credentials: { ...open.context.credentials, ...resolved } });

        await runTransaction(async (tx) => {
            const setAt = await DatabaseClock.now();

            for (const [name, value] of Object.entries(body.credentials)) {
                const reference = SecretStore.referenceOf(value);
                const data = reference
                    ? { source: "reference" as const, reference, ciphertext: null, last4: null, setAt }
                    : { source: "value" as const, reference: null, ciphertext: new Uint8Array(this.secrets.encrypt(value)), last4: value.length >= 12 ? value.slice(-4) : null, setAt };

                await tx.libraryCredential.upsert({
                    where: { libraryId_name: { libraryId: row.id, name } },
                    create: { libraryId: row.id, name, ...data },
                    update: data,
                });
            }

            await tx.library.update({ where: { id: row.id }, data: { updatedAt: setAt } });

            if (before.join(",") !== after.join(",")) {
                await this.outbox.record([{ name: "library_updated", body: { library: FileMapper.library(row), changes: { capabilities: after } } }]);
            }
        });

        this.resolver.forget(row.id);

        this.audit.record({ subject: identity.subject, action: "set_credentials", target: LibraryNames.path(row), result: "ok" });

        return LibrariesService.credentialsStatus(await this.prisma.libraryCredential.findMany({ where: { libraryId: row.id } }));
    }

    /**
     * Asks for a synchronisation of a library with its provider. A second request
     * while one runs answers with the one already running.
     *
     * @param identity - The caller.
     * @param library - The library.
     * @returns The task.
     */
    public async synchronise(identity: Identity, library: LibraryName): Promise<Record<string, unknown>> {
        const row = await this.resolver.find(identity, library);

        this.providers.get(row.provider).require("listing");

        const started = await this.startSynchronisation(row.id, identity.subject);

        this.audit.record({ subject: identity.subject, action: "sync_library", target: LibraryNames.path(row), targetUuid: started!.task.uuid, result: "ok" });

        return TasksService.toApi(started!.task);
    }

    /**
     * Starts a synchronisation of a library, or finds the one queued or
     * running, with the row of the library locked from the check to the queued
     * task, so that two requests on two replicas start one. The time it was
     * asked for is the database's, and is what the scheduler judges by.
     *
     * Raw SQL for correctness: Prisma has no `SELECT ... FOR UPDATE`, and
     * whether the library is due is judged by the database clock.
     *
     * @param libraryId - The internal id of the library.
     * @param subject - Who asks.
     * @param dueAfterMinutes - For the scheduler: start only when the last one was asked for at least this long ago.
     * @returns The task and whether it is new, or null when the library is gone or not due.
     */
    public async startSynchronisation(libraryId: bigint, subject: string, dueAfterMinutes?: number): Promise<{ task: Task; created: boolean } | null> {
        return await runTransaction(async (tx) => {
            const locked = await tx.$queryRaw<{ due: boolean }[]>`
                SELECT ("last_sync_at" IS NULL OR "last_sync_at" <= now() - make_interval(mins => ${dueAfterMinutes ?? 0}::int)) AS "due"
                FROM "file_manager"."library" WHERE "id" = ${libraryId} FOR UPDATE`;

            if (locked.length === 0) return null;

            const running = await tx.task.findFirst({ where: { kind: "library_sync", libraryId, status: { in: ["queued", "running"] } } });

            if (running) return dueAfterMinutes === undefined ? { task: running, created: false } : null;
            if (dueAfterMinutes !== undefined && !locked[0]!.due) return null;

            const task = await this.tasks.create("library_sync", subject, libraryId, null);

            await tx.$executeRaw`UPDATE "file_manager"."library" SET "last_sync_at" = now() WHERE "id" = ${libraryId}`;
            await this.tasks.enqueue("LIBRARY_SYNC", { taskUuid: task.uuid, libraryId: libraryId.toString(), ...(dueAfterMinutes !== undefined ? { scheduled: true } : {}) });

            return { task, created: true };
        });
    }

    /**
     * A library as the API answers it: its provider and what identifies it
     * there, which name it in every address, what every provider shares and,
     * under the name of its provider, where it is there and its settings. A
     * library whose provider is not turned on answers without that block.
     *
     * @param row - The row with its credentials.
     * @returns The library.
     */
    private toApi(row: LibraryWithCredentials): Record<string, unknown> {
        const provider = this.providers.find(row.provider);

        return {
            provider: row.provider,
            external_id: row.externalId,
            name: row.name,
            ...(provider ? { [provider.terms.block]: ProviderBlock.ofLibrary(provider, row) } : {}),
            capabilities: provider ? [...provider.capabilitiesOf(row.settings as Record<string, unknown>, new Set(row.credentials.map((one) => one.name)))] : [],
            credentials: LibrariesService.credentialsStatus(row.credentials),
            created_at: row.createdAt.toISOString(),
            updated_at: row.updatedAt.toISOString(),
        };
    }

    /**
     * What can be known about credentials: their names, where they come from,
     * when they were set and, for a value long enough, its last four characters.
     *
     * @param rows - The credential rows.
     * @returns The status.
     */
    private static credentialsStatus(rows: readonly LibraryCredential[]): { fields: Record<string, unknown>[] } {
        return {
            fields: [...rows].sort((one, other) => one.name.localeCompare(other.name)).map((row) => ({
                name: row.name,
                source: row.source,
                set_at: row.setAt.toISOString(),
                last4: row.last4,
            })),
        };
    }

    /**
     * The answer to a library that is already registered.
     *
     * @returns The error.
     */
    private static exists(): ProblemError {
        return ProblemError.conflict("library_exists", "This library is already registered.");
    }
}
