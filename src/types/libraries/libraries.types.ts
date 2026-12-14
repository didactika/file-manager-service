import type { Library, LibraryCredential } from "@prisma/client";

/** A library together with its stored credentials. */
export type LibraryWithCredentials = Library & { credentials: LibraryCredential[] };

/** A library about to be registered. */
export interface NewLibrary {
    /** Its key; without one it gets the key its name gives. */
    readonly key?: string;
    /** The provider that holds it. */
    readonly provider: string;
    /** What identifies it at the provider. */
    readonly externalId: string;
    /** Its name for people. */
    readonly name: string;
    /** The settings of its provider module, not yet checked. */
    readonly settings: Record<string, unknown>;
}
