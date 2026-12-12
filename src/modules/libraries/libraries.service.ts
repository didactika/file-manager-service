import { Injectable } from "@nestjs/common";
import type { Library, LibraryCredential } from "@prisma/client";
import { z } from "zod";
import { PrismaService } from "../../database/prisma.service";
import { runTransaction } from "../../database/transaction-context";
import { ProblemError } from "../../shared/http/problem.error";
import { AuditService } from "../audit/audit.service";
import LibraryAccess from "../auth/library-access";
import { EventOutbox } from "../events/event-outbox";
import FileMapper from "../files/file.mapper";
import { ProviderRegistry } from "../providers/core/provider-registry";
import { SecretStore } from "../secrets/secret-store.service";
import { TasksService } from "../tasks/tasks.service";
import { LibraryResolver } from "./library.resolver";
import type { CredentialsWriteSchema, LibraryRegistrationSchema, LibraryUpdateSchema } from "../../types/api/api.schemas";
import type { Identity } from "../../types/auth/identity.types";
import type { StorageProvider } from "../providers/core/storage-provider";

type LibraryWithCredentials = Library & { credentials: LibraryCredential[] };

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
     * The provider modules of this deployment.
     *
     * @returns Each module with its capabilities and the credentials it asks for.
     */
    public listProviders(): Record<string, unknown>[] {
        return this.providers.all().map((provider) => ({
            provider: provider.name,
            title: provider.title,
            capabilities: [...provider.capabilities],
            credentials: [...provider.credentialNames, ...provider.optionalCredentialNames],
        }));
    }

    /**
     * The libraries the identity may see.
     *
     * @param identity - The caller.
     * @returns The libraries.
     */
    public async list(identity: Identity): Promise<Record<string, unknown>[]> {
        const rows = await this.prisma.library.findMany({ include: { credentials: true }, orderBy: [{ provider: "asc" }, { externalId: "asc" }] });

        return rows.filter((row) => LibraryAccess.allows(identity, LibraryResolver.nameOf(row))).map((row) => this.toApi(row));
    }

    /**
     * Reads a library.
     *
     * @param identity - The caller.
     * @param name - `<provider>:<external_id>`.
     * @returns The library.
     */
    public async get(identity: Identity, name: string): Promise<Record<string, unknown>> {
        const row = await this.resolver.find(identity, name);

        return this.toApi({ ...row, credentials: await this.prisma.libraryCredential.findMany({ where: { libraryId: row.id } }) });
    }

    /**
     * Registers a library. A provider that needs no credentials is checked at
     * once; the others are checked when their credentials are set.
     *
     * @param identity - The caller.
     * @param body - The library.
     * @returns The library.
     */
    public async register(identity: Identity, body: z.infer<typeof LibraryRegistrationSchema>): Promise<Record<string, unknown>> {
        const provider = this.providers.get(body.provider);
        const name = `${body.provider}:${body.external_id}`;

        LibraryAccess.require(identity, name);

        const settings = LibrariesService.settings(provider, body.settings);
        const existing = await this.prisma.library.findUnique({ where: { provider_externalId: { provider: body.provider, externalId: body.external_id } } });

        if (existing) throw ProblemError.conflict("library_exists", "This library is already registered.");

        if (provider.credentialNames.length === 0) {
            await provider.verifyLibrary({ name, externalId: body.external_id, settings, credentials: {} });
        }

        const row = await runTransaction(async (tx) => {
            const created = await tx.library.create({ data: { provider: body.provider, externalId: body.external_id, name: body.name, settings: settings as object } });

            await this.outbox.record([{ name: "library_registered", body: { library: { ...FileMapper.library(created), name: created.name, capabilities: [...provider.capabilities] } } }]);

            return created;
        });

        this.audit.record({ subject: identity.subject, action: "register_library", target: name, result: "ok" });

        return this.toApi({ ...row, credentials: [] });
    }

    /**
     * Changes the name or the settings of a library.
     *
     * @param identity - The caller.
     * @param name - `<provider>:<external_id>`.
     * @param body - The changes.
     * @returns The library.
     */
    public async update(identity: Identity, name: string, body: z.infer<typeof LibraryUpdateSchema>): Promise<Record<string, unknown>> {
        const row = await this.resolver.find(identity, name);
        const provider = this.providers.get(row.provider);
        const settings = body.settings === undefined ? undefined : LibrariesService.settings(provider, body.settings);
        const updated = await runTransaction(async (tx) => {
            const saved = await tx.library.update({ where: { id: row.id }, data: { ...(body.name !== undefined ? { name: body.name } : {}), ...(settings ? { settings: settings as object } : {}) } });

            if (body.name !== undefined && body.name !== row.name) {
                await this.outbox.record([{ name: "library_updated", body: { library: FileMapper.library(saved), changes: { name: saved.name } } }]);
            }

            return saved;
        });

        this.audit.record({ subject: identity.subject, action: "update_library", target: name, result: "ok" });

        return this.toApi({ ...updated, credentials: await this.prisma.libraryCredential.findMany({ where: { libraryId: row.id } }) });
    }

    /**
     * Removes a library from the service. Its content stays at the provider.
     *
     * @param identity - The caller.
     * @param name - `<provider>:<external_id>`.
     */
    public async remove(identity: Identity, name: string): Promise<void> {
        const row = await this.resolver.find(identity, name);

        await runTransaction(async (tx) => {
            await tx.library.delete({ where: { id: row.id } });
            await this.outbox.record([{ name: "library_removed", body: { library: FileMapper.library(row) } }]);
        });

        this.audit.record({ subject: identity.subject, action: "remove_library", target: name, result: "ok" });
    }

    /**
     * Sets or rotates the credentials of a library, and checks that they open it
     * before keeping them. The values are never returned.
     *
     * @param identity - The caller.
     * @param name - `<provider>:<external_id>`.
     * @param body - The credentials, by name: a value or `secret:<name>`.
     * @returns What can be known about the credentials.
     */
    public async setCredentials(identity: Identity, name: string, body: z.infer<typeof CredentialsWriteSchema>): Promise<Record<string, unknown>> {
        const row = await this.resolver.find(identity, name);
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

        this.audit.record({ subject: identity.subject, action: "set_credentials", target: name, result: "ok" });

        return LibrariesService.credentialsStatus(await this.prisma.libraryCredential.findMany({ where: { libraryId: row.id } }));
    }

    /**
     * Asks for a synchronisation of a library with its provider. A second request
     * while one runs answers with the one already running.
     *
     * @param identity - The caller.
     * @param name - `<provider>:<external_id>`.
     * @returns The task.
     */
    public async synchronise(identity: Identity, name: string): Promise<Record<string, unknown>> {
        const row = await this.resolver.find(identity, name);

        this.providers.get(row.provider).require("listing");

        const running = await this.prisma.task.findFirst({ where: { kind: "library_sync", libraryId: row.id, status: { in: ["queued", "running"] } } });

        if (running) return TasksService.toApi(running);

        const task = await runTransaction(async () => {
            const created = await this.tasks.create("library_sync", identity.subject, row.id, null);

            await this.tasks.enqueue("LIBRARY_SYNC", { taskUuid: created.uuid, libraryId: row.id.toString() });

            return created;
        });

        this.audit.record({ subject: identity.subject, action: "sync_library", target: name, targetUuid: task.uuid, result: "ok" });

        return TasksService.toApi(task);
    }

    /**
     * A library as the API answers it.
     *
     * @param row - The row with its credentials.
     * @returns The library.
     */
    private toApi(row: LibraryWithCredentials): Record<string, unknown> {
        const provider = this.providers.all().find((one) => one.name === row.provider);

        return {
            provider: row.provider,
            external_id: row.externalId,
            name: row.name,
            settings: row.settings,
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
     * Validates the settings of a library against its module. A setting that
     * looks like a credential is refused: credentials go through their own route.
     *
     * @param provider - The module.
     * @param settings - The settings.
     * @returns The settings with their defaults.
     */
    private static settings(provider: StorageProvider, settings: Record<string, unknown>): Record<string, unknown> {
        const parsed = provider.settingsSchema.safeParse(settings);

        if (!parsed.success) {
            const issue = parsed.error.issues[0];

            throw ProblemError.invalid(`settings.${issue?.path.join(".") ?? ""}: ${issue?.message ?? "invalid"}`);
        }

        return parsed.data;
    }
}
