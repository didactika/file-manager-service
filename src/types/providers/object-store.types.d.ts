/** What an object store says about one object. */
export interface StoredObject {
    readonly sizeBytes: number | null;
    readonly mediaType: string | null;
    readonly sha256?: string | null;
}

/** One object found while listing. */
export interface ListedKey {
    readonly key: string;
    readonly sizeBytes: number | null;
    readonly mediaType?: string | null;
}

/** One page of keys. */
export interface KeyPage {
    readonly keys: readonly ListedKey[];
    readonly next: string | null;
}
