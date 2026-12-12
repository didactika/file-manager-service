import { Injectable } from "@nestjs/common";
import type { Library, LibraryCredential } from "@prisma/client";
import { activeClient } from "../../database/transaction-context";
import { ProblemError } from "../../shared/http/problem.error";
import LibraryAccess from "../auth/library-access";
import { ProviderRegistry } from "../providers/core/provider-registry";
import { SecretStore } from "../secrets/secret-store.service";
import type { StorageProvider } from "../providers/core/storage-provider";
import type { Identity } from "../../types/auth/identity.types";
import type { LibraryContext } from "../../types/providers/provider.types";

/** A library ready to be used: its row, its provider module and its context. */
export interface OpenLibrary {
    readonly row: Library;
    readonly provider: StorageProvider;
    readonly context: LibraryContext;
}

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
     * Splits the name a route carries, `<provider>:<external_id>`.
     *
     * @param name - The name.
     * @returns The provider and the identifier.
     */
    public static parse(name: string): { provider: string; externalId: string } {
        const colon = name.indexOf(":");

        if (colon <= 0 || colon === name.length - 1) throw ProblemError.invalid("library must be written as <provider>:<external_id>.");

        return { provider: name.slice(0, colon), externalId: name.slice(colon + 1) };
    }

    /**
     * The name of a library row.
     *
     * @param row - The row.
     * @returns `<provider>:<external_id>`.
     */
    public static nameOf(row: Pick<Library, "provider" | "externalId">): string {
        return `${row.provider}:${row.externalId}`;
    }

    /**
     * Finds a library the identity may see.
     *
     * @param identity - The caller, or null for the service itself.
     * @param name - `<provider>:<external_id>`.
     * @returns The row.
     * @throws ProblemError 404 when it does not exist or the identity may not see it.
     */
    public async find(identity: Identity | null, name: string): Promise<Library> {
        const { provider, externalId } = LibraryResolver.parse(name);

        if (identity) LibraryAccess.require(identity, name);

        const row = await activeClient().library.findUnique({ where: { provider_externalId: { provider, externalId } } });

        if (!row) throw ProblemError.notFound("Library");

        return row;
    }

    /**
     * Opens a library the identity may see.
     *
     * @param identity - The caller, or null for the service itself.
     * @param name - `<provider>:<external_id>`.
     * @returns The open library.
     */
    public async open(identity: Identity | null, name: string): Promise<OpenLibrary> {
        return await this.openRow(await this.find(identity, name));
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

        return { row, provider, context: { name: LibraryResolver.nameOf(row), externalId: row.externalId, settings: row.settings as Record<string, unknown>, credentials: await this.resolve(credentials) } };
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
