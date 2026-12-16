import type { Library, LibraryCredential } from "@prisma/client";

/** A library together with its stored credentials. */
export type LibraryWithCredentials = Library & { credentials: LibraryCredential[] };

/**
 * What names a library outside the service: the provider that holds it and
 * what identifies it there. No two libraries share both.
 */
export interface LibraryName {
    /** The provider that holds it. */
    readonly provider: string;
    /** What identifies it at the provider: a bucket, a container, a library id. */
    readonly externalId: string;
}

/** A library about to be registered. */
export interface NewLibrary extends LibraryName {
    /** Its name for people. */
    readonly name: string;
    /** The settings of its provider module, not yet checked. */
    readonly settings: Record<string, unknown>;
}
