import type { Library, LibraryCredential } from "@prisma/client";

/** A library together with its stored credentials. */
export type LibraryWithCredentials = Library & { credentials: LibraryCredential[] };
