import { Injectable } from "@nestjs/common";
import type { LibraryCredential } from "@prisma/client";
import { z } from "zod";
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
import LibraryKey from "./library-key";
import { LibraryResolver } from "./library.resolver";
import type { CredentialsWriteSchema, LibraryRegistrationSchema, LibraryUpdateSchema } from "../../types/api/api.schemas";
import type { Identity } from "../../types/auth/identity.types";
import type { LibraryWithCredentials, NewLibrary } from "../../types/libraries/libraries.types";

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
     * The libraries the identity may see.
     *
     * @param identity - The caller.
     * @returns The libraries, in key order.
     */
    public async list(identity: Identity): Promise<Record<string, unknown>[]> {
        const rows = await this.prisma.library.findMany({ include: { credentials: true }, orderBy: { key: "asc" } });

        return rows.filter((row) => LibraryAccess.allows(identity, row.key)).map((row) => this.toApi(row));
    }

    /**
     * Reads a library.
     *
     * @param identity - The caller.
     * @param key - The key of the library.
     * @returns The library.
     */
    public async get(identity: Identity, key: string): Promise<Record<string, unknown>> {
        const row = await this.resolver.find(identity, key);

        return this.toApi({ ...row, credentials: await this.prisma.libraryCredential.findMany({ where: { libraryId: row.id } }) });
    }

    /**
     * Registers a library from the body of a request: what every provider
     * shares, and the block of its provider, which says where the library is.
     *
     * @param identity - The caller.
     * @param body - The library.
     * @returns The library.
     * @throws ProblemError 400 when the block is missing, does not say where the library is or has fields its provider does not know.
     */
    public async register(identity: Identity, body: z.infer<typeof LibraryRegistrationSchema>): Promise<Record<string, unknown>> {
        const provider = this.providers.get(body.provider);
        const block = ProviderBlock.read(provider, body, ["key", "provider", "name"]);

        if (!block) throw ProblemError.invalid(`${provider.terms.block} is required: it says where the library is at the provider.`);

        const place = ProviderBlock.place(provider, block);

        if (place.externalId === undefined) throw ProblemError.invalid(`${provider.terms.block}.${provider.terms.library} is required.`);

        return await this.create(identity, { key: body.key, provider: body.provider, externalId: place.externalId, name: body.name, settings: place.settings });
    }

    /**
     * Registers a library. A provider that needs no credentials is checked at
     * once; the others are checked when their credentials are set. Without a
     * key, the library gets the one its name gives, numbered when it is taken.
     *
     * @param identity - The caller.
     * @param library - The library.
     * @returns The library.
     * @throws ProblemError 409 `library_exists` when it is already registered, `library_key_taken` when another library has the key.
     */
    public async create(identity: Identity, library: NewLibrary): Promise<Record<string, unknown>> {
        const provider = this.providers.get(library.provider);
        const settings = ProviderBlock.settings(provider, library.settings);
        const existing = await this.prisma.library.findUnique({ where: { provider_externalId: { provider: library.provider, externalId: library.externalId } } });

        if (existing) throw ProblemError.conflict("library_exists", "This library is already registered.");

        const key = library.key ?? await this.freeKey(library.name);

        LibraryAccess.require(identity, key);

        if (library.key !== undefined && await this.prisma.library.findUnique({ where: { key } })) {
            throw ProblemError.conflict("library_key_taken", "Another library has this key.");
        }

        if (provider.credentialNames.length === 0) {
            await provider.verifyLibrary({ key, externalId: library.externalId, settings, credentials: {} });
        }

        const row = await runTransaction(async (tx) => {
            const created = await tx.library.create({ data: { key, provider: library.provider, externalId: library.externalId, name: library.name, settings: settings as object } });

            await this.outbox.record([{ name: "library_registered", body: { library: { ...FileMapper.library(created), name: created.name, capabilities: [...provider.capabilities] } } }]);

            return created;
        });

        this.audit.record({ subject: identity.subject, action: "register_library", target: key, result: "ok" });

        return this.toApi({ ...row, credentials: [] });
    }

    /**
     * Changes the name of a library, the settings in the block of its
     * provider, or both. Where the library is at the provider never changes.
     *
     * @param identity - The caller.
     * @param key - The key of the library.
     * @param body - The changes.
     * @returns The library.
     * @throws ProblemError 400 when there is nothing to change, 422 `library_place_fixed` when the block names another place.
     */
    public async update(identity: Identity, key: string, body: z.infer<typeof LibraryUpdateSchema>): Promise<Record<string, unknown>> {
        const row = await this.resolver.find(identity, key);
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

        this.audit.record({ subject: identity.subject, action: "update_library", target: key, result: "ok" });

        return this.toApi({ ...updated, credentials: await this.prisma.libraryCredential.findMany({ where: { libraryId: row.id } }) });
    }

    /**
     * Removes a library from the service. Its content stays at the provider.
     *
     * @param identity - The caller.
     * @param key - The key of the library.
     */
    public async remove(identity: Identity, key: string): Promise<void> {
        const row = await this.resolver.find(identity, key);

        await runTransaction(async (tx) => {
            await tx.library.delete({ where: { id: row.id } });
            await this.outbox.record([{ name: "library_removed", body: { library: FileMapper.library(row) } }]);
        });

        this.audit.record({ subject: identity.subject, action: "remove_library", target: key, result: "ok" });
    }

    /**
     * Sets or rotates the credentials of a library, and checks that they open it
     * before keeping them. The values are never returned.
     *
     * @param identity - The caller.
     * @param key - The key of the library.
     * @param body - The credentials, by name: a value or `secret:<name>`.
     * @returns What can be known about the credentials.
     */
    public async setCredentials(identity: Identity, key: string, body: z.infer<typeof CredentialsWriteSchema>): Promise<Record<string, unknown>> {
        const row = await this.resolver.find(identity, key);
        const provider = this.providers.get(row.provider);
        const known = new Set([...provider.credentialNames, ...provider.optionalCredentialNames]);
        const unknown = Object.keys(body.credentials).filter((key) => !known.has(key));

        if (unknown.length > 0) throw ProblemError.invalid(`unknown credentials: ${unknown.join(", ")}.`);

        const current = await this.prisma.libraryCredential.findMany({ where: { libraryId: row.id } });
        const missing = provider.credentialNames.filter((key) => !(key in body.credentials) && !current.some((one) => one.name === key));

        if (missing.length > 0) throw ProblemError.invalid(`missing credentials: ${missing.join(", ")}.`);

        const resolved: Record<string, string> = {};

        for (const [key, value] of Object.entries(body.credentials)) {
            const reference = SecretStore.referenceOf(value);

            resolved[key] = reference ? await this.secrets.resolve(reference) : value;
        }

        const open = await this.resolver.openRow(row);

        await provider.verifyLibrary({ ...open.context, credentials: { ...open.context.credentials, ...resolved } });

        await runTransaction(async (tx) => {
            for (const [key, value] of Object.entries(body.credentials)) {
                const reference = SecretStore.referenceOf(value);
                const data = reference
                    ? { source: "reference" as const, reference, ciphertext: null, last4: null, setAt: new Date() }
                    : { source: "value" as const, reference: null, ciphertext: new Uint8Array(this.secrets.encrypt(value)), last4: value.length >= 12 ? value.slice(-4) : null, setAt: new Date() };

                await tx.libraryCredential.upsert({
                    where: { libraryId_name: { libraryId: row.id, name: key } },
                    create: { libraryId: row.id, name: key, ...data },
                    update: data,
                });
            }
        });

        this.audit.record({ subject: identity.subject, action: "set_credentials", target: key, result: "ok" });

        return LibrariesService.credentialsStatus(await this.prisma.libraryCredential.findMany({ where: { libraryId: row.id } }));
    }

    /**
     * Asks for a synchronisation of a library with its provider. A second request
     * while one runs answers with the one already running.
     *
     * @param identity - The caller.
     * @param key - The key of the library.
     * @returns The task.
     */
    public async synchronise(identity: Identity, key: string): Promise<Record<string, unknown>> {
        const row = await this.resolver.find(identity, key);

        this.providers.get(row.provider).require("listing");

        const running = await this.prisma.task.findFirst({ where: { kind: "library_sync", libraryId: row.id, status: { in: ["queued", "running"] } } });

        if (running) return TasksService.toApi(running);

        const task = await runTransaction(async () => {
            const created = await this.tasks.create("library_sync", identity.subject, row.id, null);

            await this.tasks.enqueue("LIBRARY_SYNC", { taskUuid: created.uuid, libraryId: row.id.toString() });

            return created;
        });

        this.audit.record({ subject: identity.subject, action: "sync_library", target: key, targetUuid: task.uuid, result: "ok" });

        return TasksService.toApi(task);
    }

    /**
     * A library as the API answers it: what every provider shares and, under
     * the name of its provider, where it is there and its settings. A library
     * whose provider is not turned on answers without that block.
     *
     * @param row - The row with its credentials.
     * @returns The library.
     */
    private toApi(row: LibraryWithCredentials): Record<string, unknown> {
        const provider = this.providers.find(row.provider);

        return {
            key: row.key,
            name: row.name,
            provider: row.provider,
            ...(provider ? { [provider.terms.block]: ProviderBlock.ofLibrary(provider, row) } : {}),
            capabilities: provider ? [...provider.capabilities] : [],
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
     * The first free key the name of a library gives.
     *
     * @param name - The name.
     * @returns The key.
     * @throws ProblemError 409 `library_key_taken` when the name gives no free key: the caller has to choose one.
     */
    private async freeKey(name: string): Promise<string> {
        const candidates = LibraryKey.candidates(name);
        const taken = new Set((await this.prisma.library.findMany({ where: { key: { in: candidates } }, select: { key: true } })).map((one) => one.key));
        const free = candidates.find((one) => !taken.has(one));

        if (!free) throw ProblemError.conflict("library_key_taken", "The keys this name gives are taken: send a key of your own.");

        return free;
    }
}
