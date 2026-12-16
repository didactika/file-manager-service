import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Library, LibraryCredential } from "@prisma/client";
import { activeClient } from "../../database/transaction-context";
import { ProblemError } from "../../shared/http/problem.error";
import LibraryAccess from "../auth/library-access";
import { ProviderRegistry } from "../providers/core/provider-registry";
import { SecretStore } from "../secrets/secret-store.service";
import type { Identity } from "../../types/auth/identity.types";
import type { LibraryName } from "../../types/libraries/libraries.types";
import type { OpenLibrary } from "../../types/libraries/library-resolver.types";

/** How many open libraries a process keeps at most. */
const CACHE_LIMIT = 1000;

/**
 * Finds libraries and opens them: reads the row, picks the provider module and
 * resolves the credentials, which are decrypted only here.
 *
 * An open library is kept for `LIBRARY_CACHE_SECONDS`, keyed by its row and
 * by the time the row last changed, which setting a credential moves too: a
 * list or a synchronisation that opens the same library for each of its files
 * reads and decrypts its credentials once. A credential that is a reference to
 * the secret directory is read again when the time is up.
 */
@Injectable()
export class LibraryResolver {
    private readonly cacheMs: number;

    private readonly opened = new Map<string, { version: number; until: number; library: OpenLibrary }>();

    public constructor(
        config: ConfigService,
        private readonly providers: ProviderRegistry,
        private readonly secrets: SecretStore,
    ) {
        this.cacheMs = config.getOrThrow<number>("LIBRARY_CACHE_SECONDS") * 1000;
    }

    /**
     * Finds a library the identity may see, by its provider and by what
     * identifies it there.
     *
     * @param identity - The caller, or null for the service itself.
     * @param library - The library.
     * @returns The row.
     * @throws ProblemError 404 when it is not registered or the identity may not see it.
     */
    public async find(identity: Identity | null, library: LibraryName): Promise<Library> {
        if (identity) LibraryAccess.require(identity, library);

        const row = await activeClient().library.findUnique({ where: { provider_externalId: { provider: library.provider, externalId: library.externalId } } });

        if (!row) throw ProblemError.notFound("Library");

        return row;
    }

    /**
     * Opens a library the identity may see.
     *
     * @param identity - The caller, or null for the service itself.
     * @param library - The library.
     * @returns The open library.
     */
    public async open(identity: Identity | null, library: LibraryName): Promise<OpenLibrary> {
        return await this.openRow(await this.find(identity, library));
    }

    /**
     * Opens a library by its row.
     *
     * @param row - The row.
     * @returns The open library.
     */
    public async openRow(row: Library): Promise<OpenLibrary> {
        const key = row.id.toString();
        const kept = this.opened.get(key);

        if (kept && kept.version === row.updatedAt.getTime() && kept.until > Date.now()) return { ...kept.library, row };

        const provider = this.providers.get(row.provider);
        const credentials = await activeClient().libraryCredential.findMany({ where: { libraryId: row.id } });
        const library: OpenLibrary = { row, provider, context: { externalId: row.externalId, settings: row.settings as Record<string, unknown>, credentials: await this.resolve(credentials) } };

        if (this.cacheMs > 0) {
            if (this.opened.size >= CACHE_LIMIT) this.opened.clear();

            this.opened.set(key, { version: row.updatedAt.getTime(), until: Date.now() + this.cacheMs, library });
        }

        return library;
    }

    /**
     * Forgets an open library, so that the next call opens it again.
     *
     * @param id - The internal id of the library.
     */
    public forget(id: bigint): void {
        this.opened.delete(id.toString());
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
