/** A file or folder as the Bunny Storage API lists it. */
export interface StorageEntry {
    ObjectName: string;
    Path: string;
    IsDirectory: boolean;
    Length: number;
    Checksum?: string | null;
}
