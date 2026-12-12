import type { ProcessType } from "@prisma/client";

/** What every job keeps, whatever its type. */
export interface ProcessDetailsBase {
    /** Why the last attempt did not finish it. */
    lastReason?: string;

    /** How many times the job waited without spending an attempt. */
    waits?: number;

    /** Why the job was deliberately not done. */
    skippedReason?: string;
}

/** A signed notice of a provider about one of its files. */
export interface ProviderNotificationDetails extends ProcessDetailsBase {
    libraryId: string;
    providerRef: string;
}

/** An upload whose provider sends no notice: check whether the content arrived. */
export interface UploadVerificationDetails extends ProcessDetailsBase {
    fileUuid: string;
    /** When the file was created, to stop checking after `UPLOAD_VERIFICATION_MAX_HOURS`. */
    since: string;
    /** How many checks were made. */
    checks?: number;
}

/** The plan of a library synchronisation. */
export interface LibrarySyncDetails extends ProcessDetailsBase {
    taskUuid: string;
    libraryId: string;
}

/** One page of a library synchronisation. */
export interface LibrarySyncPageDetails extends ProcessDetailsBase {
    taskUuid: string;
    libraryId: string;
    /** Where the page starts at the provider; null for the first one. */
    cursor: string | null;
    /** Position of the page, from 1. */
    page: number;
    /** When the synchronisation started: files the provider no longer has and not seen since are removed at the end. */
    startedAt: string;
}

/** A change to apply to a file of a batch. */
export interface BatchUpdateItem {
    uuid: string;
    changes: Record<string, unknown>;
}

/** Changes to several files, asked for as a task. */
export interface BatchUpdateDetails extends ProcessDetailsBase {
    taskUuid: string;
    subject: string;
    libraries: "*" | string[];
    items: BatchUpdateItem[];
}

/** Deletion of several files, asked for as a task. */
export interface BatchDeleteDetails extends ProcessDetailsBase {
    taskUuid: string;
    subject: string;
    libraries: "*" | string[];
    uuids: string[];
}

/** One target swept past its retention. */
export interface RetentionCleanupDetails extends ProcessDetailsBase {
    target:
        | "finished_job"
        | "failed_job"
        | "provider_call"
        | "audit_entry"
        | "message"
        | "metric"
        | "deleted_record"
        | "task"
        | "grant"
        | "upload";
}

/** The details of each type of job. */
export interface ProcessDetailsByType {
    [ProcessType.PROVIDER_NOTIFICATION]: ProviderNotificationDetails;
    [ProcessType.UPLOAD_VERIFICATION]: UploadVerificationDetails;
    [ProcessType.LIBRARY_SYNC]: LibrarySyncDetails;
    [ProcessType.LIBRARY_SYNC_PAGE]: LibrarySyncPageDetails;
    [ProcessType.BATCH_UPDATE]: BatchUpdateDetails;
    [ProcessType.BATCH_DELETE]: BatchDeleteDetails;
    [ProcessType.RETENTION_CLEANUP]: RetentionCleanupDetails;
}

/** The details of any job. */
export type ProcessDetails = ProcessDetailsByType[ProcessType];
