import type { StorageProvider } from "../../../src/modules/providers/core/storage-provider";
import type { LibraryContext } from "../../../src/types/providers/provider.types";

/** How a provider is exercised by the common suite. */
export interface ContractOptions {
    /** Builds the module and the library to use. */
    readonly setup: () => Promise<{ provider: StorageProvider; library: LibraryContext }>;
    /** Whether an address signed by the provider can be fetched from the tests. */
    readonly signedUrlsReachable?: boolean;
    /** Whether the module reads a file whole when asked for a range: those that always sign an address leave ranges to it. */
    readonly wholeOnRange?: boolean;
}
