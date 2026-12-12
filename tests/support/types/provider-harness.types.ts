import type { StorageProvider } from "../../../src/modules/providers/core/storage-provider";
import type { LibraryContext } from "../../../src/types/providers/provider.types";

/** How a provider is exercised by the common suite. */
export interface ContractOptions {
    /** Builds the module and the library to use. */
    readonly setup: () => Promise<{ provider: StorageProvider; library: LibraryContext }>;
    /** Whether an address signed by the provider can be fetched from the tests. */
    readonly signedUrlsReachable?: boolean;
}
