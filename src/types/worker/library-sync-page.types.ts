import type { Attachment, File, Library } from "@prisma/client";

/** The counters of a synchronisation, kept in the task as it goes. */
export interface SyncCounts {
    created: number;
    updated: number;
    deleted: number;
}

/** A known file as a synchronisation reads it: with its library and its attachments. */
export type SyncedFile = File & { library: Library; attachments: Attachment[] };
