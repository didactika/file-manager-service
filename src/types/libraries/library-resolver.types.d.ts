import type { Library } from "@prisma/client";
import type { StorageProvider } from "../../modules/providers/core/storage-provider";
import type { LibraryContext } from "../providers/provider.types";

/** A library ready to be used: its row, its provider module and its context. */
export interface OpenLibrary {
    readonly row: Library;
    readonly provider: StorageProvider;
    readonly context: LibraryContext;
}
