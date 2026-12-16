import type { NamedAttachment } from "../attachments/attachments.types";
import type { FileFailureReason } from "../files/file-state.types";

/** A library named by the provider that holds it and by what identifies it there. */
export interface LibraryReferenceBody {
    provider: string;
    external_id: string;
}

/** A file named by its `uuid` and its library. */
export interface FileReferenceBody {
    uuid: string;
    library: LibraryReferenceBody;
}

/** What is known of a file as audio or video. */
export interface MediaBody {
    duration_seconds: number;
}

/** The sheet of a file, as the events carry it; `media` only once the provider has told something of it. */
export interface FileSheetBody extends FileReferenceBody {
    folder: string | null;
    name: string;
    media_type: string;
    size_bytes: number | null;
    metadata: Record<string, string>;
    media?: MediaBody;
}

/** A rendition, as the events carry it. */
export interface RenditionSummaryBody {
    key: string;
    kind: "original" | "video" | "audio";
    has_audio: boolean;
    has_video: boolean;
    size_bytes: number | null;
}

/** An attachment, as the events carry it: its sheet, never its content. */
export interface AttachmentReferenceBody {
    kind: string;
    key: string;
    language: string | null;
    origin: "manual" | "generated";
}

/** The whole sheet of an attachment, as `attachment_read` carries it beside its content. */
export interface AttachmentSheetBody extends AttachmentReferenceBody {
    /** Whether the service knows the content: `unknown` while `sha256` is null. */
    content_state: "unknown" | "known";
    label: string | null;
    sha256: string | null;
    media_type: string;
    size_bytes: number;
}

/** The request of an order, as its answer carries it back. */
export interface OrderRequestBody {
    uuid: string;
    reference: string | null;
}

/** Who asked, carried by every answer to an order. */
export interface OrderOriginBody {
    request: OrderRequestBody;
    /** The `EVENT_NAMESPACE` of the service that sent the order. */
    requester: string;
}

/** Why an order was refused. */
export interface OrderFailureBody<Code extends string> {
    reason_code: Code;
    message: string;
    retryable: boolean;
}

/** Why `issue_read_grant` was refused. */
export type ReadGrantRefusalCode = "file_not_found" | "file_not_available" | "no_audio" | "rendition_not_found" | "invalid_order" | "retries_exhausted";

/** Why `store_attachment` was refused. */
export type AttachmentRefusalCode = "manual_exists" | "exists" | "superseded" | "file_not_found" | "invalid_attachment" | "invalid_order" | "retries_exhausted";

/** Why `read_attachment` was refused. */
export type AttachmentReadRefusalCode = "attachment_not_found" | "attachment_too_large" | "attachment_not_text" | "file_not_found" | "invalid_order" | "retries_exhausted";

/** Why `revoke_read_grant` was refused. */
export type ReadGrantRevocationRefusalCode = "grant_not_found" | "invalid_order" | "retries_exhausted";

/** A grant revoked by `revoke_read_grant`, with when it was first revoked. */
export interface RevokedGrantBody {
    uuid: string;
    revoked_at: string;
}

/** Where an adopted file is in its life when a synchronisation finds it. */
export type ImportedStatus = "pending_upload" | "processing" | "available" | "failed";

/** A read grant, as `read_grant_issued` carries it; `url` is sealed for the requester when its key is known. */
export interface IssuedGrantBody {
    uuid: string;
    rendition: string;
    url: string;
    expires_at: string;
    max_uses: number | null;
}

/** Every fact the service publishes, by name, with its domain objects. */
export type FileManagerEvent =
    | { name: "library_registered"; body: { library: LibraryReferenceBody & { name: string; capabilities: string[] } } }
    | { name: "library_updated"; body: { library: LibraryReferenceBody; changes: { name?: string; capabilities?: string[] } } }
    | { name: "library_removed"; body: { library: LibraryReferenceBody } }
    | { name: "file_created"; body: { file: FileSheetBody } }
    | { name: "file_imported"; body: { file: FileSheetBody & { status: ImportedStatus }; renditions: RenditionSummaryBody[]; attachments: AttachmentReferenceBody[] } }
    | { name: "file_available"; body: { file: FileSheetBody; renditions: RenditionSummaryBody[]; attachments: AttachmentReferenceBody[] } }
    | { name: "file_failed"; body: { file: FileSheetBody; failure: { reason_code: FileFailureReason; message: string } } }
    | { name: "file_expired"; body: { file: FileReferenceBody; expired_at: string } }
    | { name: "file_updated"; body: { file: FileReferenceBody; changes: Partial<Omit<FileSheetBody, "uuid" | "library">> } }
    | { name: "file_deleted"; body: { file: FileReferenceBody } }
    | { name: "attachment_stored"; body: { file: FileReferenceBody; attachment: AttachmentReferenceBody & { sha256: string | null } } & Partial<OrderOriginBody> }
    | { name: "attachment_refused"; body: OrderOriginBody & { file: { uuid: string }; attachment: { kind: string; key: string }; failure: OrderFailureBody<AttachmentRefusalCode> } }
    | { name: "read_grant_issued"; body: OrderOriginBody & { file: { uuid: string }; grant: IssuedGrantBody } }
    | { name: "read_grant_refused"; body: OrderOriginBody & { file: { uuid: string }; failure: OrderFailureBody<ReadGrantRefusalCode> } }
    | { name: "read_grant_revoked"; body: OrderOriginBody & { grants: RevokedGrantBody[]; not_found: string[] } }
    | { name: "read_grant_revocation_refused"; body: OrderOriginBody & { grants: { uuid: string }[]; failure: OrderFailureBody<ReadGrantRevocationRefusalCode> } }
    | { name: "attachment_read"; body: OrderOriginBody & { file: { uuid: string }; attachment: AttachmentSheetBody; content: string } }
    | { name: "attachment_read_refused"; body: OrderOriginBody & { file: { uuid: string }; attachment: NamedAttachment; failure: OrderFailureBody<AttachmentReadRefusalCode> } }
    | { name: "attachment_removed"; body: { file: FileReferenceBody; attachment: AttachmentReferenceBody } }
    | { name: "library_synchronised"; body: { library: LibraryReferenceBody; task: { uuid: string; outcome: "clean" | "partial" | "withheld" }; counts: { created: number; updated: number; deleted: number } } }
    | { name: "notification_generated"; body: { notification: { kind: string; severity: "warning" | "error"; details_version: number; details: Record<string, unknown> } } };

/**
 * A fact to write to the outbox, with the `uuid` of its message when it must
 * be the same however often it is written: the answer to an order, so that
 * the order is answered once. An answer is marked as one: a requester waits
 * for it, so it is never settled as published while no queue takes it.
 */
export type OutboxEntry = FileManagerEvent & { uuid?: string; answer?: boolean };
