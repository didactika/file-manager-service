/** A library named by its provider and its identifier in it. */
export interface LibraryReferenceBody {
    provider: string;
    external_id: string;
}

/** A file named by its `uuid` and its library. */
export interface FileReferenceBody {
    uuid: string;
    library: LibraryReferenceBody;
}

/** The sheet of a file, as the events carry it. */
export interface FileSheetBody extends FileReferenceBody {
    folder: string | null;
    name: string;
    media_type: string;
    size_bytes: number | null;
    duration_seconds: number | null;
    languages: string[];
    metadata: Record<string, string>;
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

/** Every fact the service publishes, by name, with its domain objects. */
export type FileManagerEvent =
    | { name: "library_registered"; body: { library: LibraryReferenceBody & { name: string; capabilities: string[] } } }
    | { name: "library_updated"; body: { library: LibraryReferenceBody; changes: { name?: string; capabilities?: string[] } } }
    | { name: "library_removed"; body: { library: LibraryReferenceBody } }
    | { name: "file_created"; body: { file: FileSheetBody } }
    | { name: "file_available"; body: { file: FileSheetBody; renditions: RenditionSummaryBody[]; attachments: AttachmentReferenceBody[] } }
    | { name: "file_updated"; body: { file: FileReferenceBody; changes: Partial<Omit<FileSheetBody, "uuid" | "library">> } }
    | { name: "file_deleted"; body: { file: FileReferenceBody } }
    | { name: "attachment_stored"; body: { file: FileReferenceBody; attachment: AttachmentReferenceBody & { sha256: string | null } } }
    | { name: "attachment_removed"; body: { file: FileReferenceBody; attachment: AttachmentReferenceBody } }
    | { name: "library_synchronised"; body: { library: LibraryReferenceBody; task: { uuid: string }; counts: { created: number; updated: number; deleted: number } } }
    | { name: "notification_generated"; body: { notification: { kind: string; severity: "warning" | "error"; details_version: number; details: Record<string, unknown> } } };
