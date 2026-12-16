import type { ProcessType } from "@prisma/client";
import type { NamedAttachment } from "../attachments/attachments.types";

/** What every job keeps, whatever its type. */
export interface ProcessDetailsBase {
    /** Why the last attempt did not finish it. */
    lastReason?: string;

    /** How many times the job waited without spending an attempt. */
    waits?: number;

    /** Why the job was deliberately not done. */
    skippedReason?: string;

    /** When the job started its current run of waits, as an ISO instant; waiting past the ceiling fails it. */
    waitingSince?: string;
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
    /** Started by the service on its own, every `LIBRARY_SYNC_INTERVAL_MINUTES`. */
    scheduled?: boolean;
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
    /** Started by the service on its own: its removals are held back above `LIBRARY_SYNC_MAX_DELETE_PERCENT`. */
    scheduled?: boolean;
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
        | "received_message"
        | "metric"
        | "deleted_record"
        | "task"
        | "grant"
        | "upload";
}

/** What every job of an order keeps: the order and who sent it. */
export interface OrderOriginDetails extends ProcessDetailsBase {
    /** The `uuid` of the order message; one job per order. */
    orderUuid: string;
    request: { uuid: string; reference: string | null };
    /** The `EVENT_NAMESPACE` of the requester. */
    requester: string;
    /** The name of the key that signed the order, when its signature was checked. */
    signer: string | null;
}

/** What every job of an order about a file keeps: the order, who sent it and its file. */
export interface OrderJobDetails extends OrderOriginDetails {
    fileUuid: string;
}

/** The order `revoke_read_grant`: revoke grants the requester was issued. */
export interface RevokeReadGrantDetails extends OrderOriginDetails {
    /** The grants, each once. */
    grantUuids: string[];
}

/** Something a provider holds that no file owns any more, to remove there. */
export interface ProviderObjectDetails extends ProcessDetailsBase {
    /** The internal id of the library, as text. */
    libraryId: string;
    /** Where the provider keeps it. */
    providerRef: string;
    /** The file it was, or was meant to be. */
    fileUuid: string;
}

/** The order `issue_read_grant`: a read grant of a file for the requester. */
export interface IssueReadGrantDetails extends OrderJobDetails {
    /** `audio`, `original` or the key of a rendition. */
    rendition: string;
    expiresInSeconds: number | null;
    maxUses: number | null;
}

/** The order `store_attachment`: an attachment written for the requester. */
export interface StoreAttachmentDetails extends OrderJobDetails {
    attachment: {
        kind: string;
        key: string;
        label: string | null;
        language: string | null;
        origin: "manual" | "generated";
        media_type: string;
        content: string;
        encoding: "utf-8" | "base64";
    };
    replace: "always" | "generated_only" | "never";
    /** The `fired_at` of the order; absent in jobs queued before it was kept. */
    firedAt?: string;
}

/** The order `read_attachment`: the content of an attachment read for the requester. */
export interface ReadAttachmentDetails extends OrderJobDetails {
    /** The attachment as the order named it, given back as it is when the order is refused. */
    attachment: NamedAttachment;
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
    [ProcessType.ISSUE_READ_GRANT]: IssueReadGrantDetails;
    [ProcessType.STORE_ATTACHMENT]: StoreAttachmentDetails;
    [ProcessType.READ_ATTACHMENT]: ReadAttachmentDetails;
    [ProcessType.REVOKE_READ_GRANT]: RevokeReadGrantDetails;
    [ProcessType.PROVIDER_ORPHAN_CLEANUP]: ProviderObjectDetails;
    [ProcessType.PROVIDER_OBJECT_DELETION]: ProviderObjectDetails;
}

/** The details of any job. */
export type ProcessDetails = ProcessDetailsByType[ProcessType];
