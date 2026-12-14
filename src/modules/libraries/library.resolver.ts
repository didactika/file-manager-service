import { Injectable } from "@nestjs/common";
import type { Library, LibraryCredential } from "@prisma/client";
import { activeClient } from "../../database/transaction-context";
import { ProblemError } from "../../shared/http/problem.error";
import LibraryAccess from "../auth/library-access";
import { ProviderRegistry } from "../providers/core/provider-registry";
import { SecretStore } from "../secrets/secret-store.service";
import type { Identity } from "../../types/auth/identity.types";
import type { OpenLibrary } from "../../types/libraries/library-resolver.types";

/**
 * Finds libraries and opens them: reads the row, picks the provider module and
 * resolves the credentials, which are decrypted only here and only for the call
 * that needs them.
 */
@Injectable()
export class LibraryResolver {
    public constructor(
        private readonly providers: ProviderRegistry,
        private readonly secrets: SecretStore,
    ) {}

    /**
     * Finds a library the identity may see.
     *
     * @param identity - The caller, or null for the service itself.
     * @param key - The key of the library.
     * @returns The row.
     * @throws ProblemError 404 when it does not exist or the identity may not see it.
     */
    public async find(identity: Identity | null, key: string): Promise<Library> {
        if (identity) LibraryAccess.require(identity, key);

        const row = await activeClient().library.findUnique({ where: { key } });

        if (!row) throw ProblemError.notFound("Library");

        return row;
    }

    /**
     * Finds a library by where it is at its provider, for the routes of a
     * provider, which name things as the provider does.
     *
     * @param identity - The caller.
     * @param provider - The provider.
     * @param externalId - What identifies the library at the provider.
     * @param what - What is being looked for, for the message.
     * @returns The row.
     * @throws ProblemError 404 when it is not registered or the identity may not see it.
     */
    public async findAtProvider(identity: Identity, provider: string, externalId: string, what = "Library"): Promise<Library> {
        const row = await activeClient().library.findUnique({ where: { provider_externalId: { provider, externalId } } });

        if (!row || !LibraryAccess.allows(identity, row.key)) throw ProblemError.notFound(what);

        return row;
    }

    /**
     * Opens a library the identity may see.
     *
     * @param identity - The caller, or null for the service itself.
     * @param key - The key of the library.
     * @returns The open library.
     */
    public async open(identity: Identity | null, key: string): Promise<OpenLibrary> {
        return await this.openRow(await this.find(identity, key));
    }

    /**
     * Opens a library by its row.
     *
     * @param row - The row.
     * @returns The open library.
     */
    public async openRow(row: Library): Promise<OpenLibrary> {
        const provider = this.providers.get(row.provider);
        const credentials = await activeClient().libraryCredential.findMany({ where: { libraryId: row.id } });

        return { row, provider, context: { key: row.key, externalId: row.externalId, settings: row.settings as Record<string, unknown>, credentials: await this.resolve(credentials) } };
    }

    /**
     * Opens a library by its internal id, for the worker.
     *
     * @param id - The internal id.
     * @returns The open library, or null when it no longer exists.
     */
    public async openById(id: bigint): Promise<OpenLibrary | null> {
        const row = await activeClient().library.findUnique({ where: { id } });

        return row ? await this.openRow(row) : null;
    }

    /**
     * Decrypts or reads every credential of a library.
     *
     * @param rows - The credential rows.
     * @returns The values, by name.
     */
    private async resolve(rows: readonly LibraryCredential[]): Promise<Record<string, string>> {
        const entries = await Promise.all(rows.map(async (row) => [
            row.name,
            row.source === "reference" ? await this.secrets.resolve(row.reference ?? "") : this.secrets.decrypt(row.ciphertext ?? new Uint8Array()),
        ] as const));

        return Object.fromEntries(entries);
    }
}
