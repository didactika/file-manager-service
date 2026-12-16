import type { Attachment, File, Library } from "@prisma/client";

/** The counters of a synchronisation, kept in the task as it goes. */
export interface SyncCounts {
    created: number;
    updated: number;
    deleted: number;
}

/** A known file as a synchronisation reads it: with its library and its attachments. */
export type SyncedFile = File & { library: Library; attachments: Attachment[] };

/**
 * Why a synchronisation held back the removal of the files it did not list:
 *
 * - `empty_listing`: the provider listed nothing for a library that has files;
 * - `over_percent`: more than `LIBRARY_SYNC_MAX_DELETE_PERCENT` of the files would go;
 * - `confirmations_exhausted`: more files than `LIBRARY_SYNC_MAX_CONFIRMATIONS` were left to confirm with the provider.
 */
export type WithheldReason = "empty_listing" | "over_percent" | "confirmations_exhausted";
