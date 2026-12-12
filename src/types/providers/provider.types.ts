import type { Readable } from "node:stream";

/** What a provider module can do. The API answers 501 when asked for something the provider lacks. */
export type Capability =
    | "direct_upload"
    | "resumable_upload"
    | "signed_urls"
    | "renditions"
    | "attachments"
    | "webhooks"
    | "batch_delete"
    | "copy_from_url"
    | "listing";

/** Every capability, in the order the contract lists them. */
export const CAPABILITIES: readonly Capability[] = [
    "direct_upload",
    "resumable_upload",
    "signed_urls",
    "renditions",
    "attachments",
    "webhooks",
    "batch_delete",
    "copy_from_url",
    "listing",
];

/** A library as a provider module sees it: its identifier, its settings and its resolved credentials. */
export interface LibraryContext {
    /** Name of the library, `<provider>:<external_id>`; used in logs and limits. */
    readonly name: string;
    readonly externalId: string;
    readonly settings: Readonly<Record<string, unknown>>;
    readonly credentials: Readonly<Record<string, string>>;
}

/** What the service asks a provider to reserve for a new file. */
export interface NewObject {
    readonly uuid: string;
    readonly name: string;
    readonly mediaType: string;
    readonly sizeBytes?: number;
    readonly folder?: string | null;
}

/** A reserved file at the provider. */
export interface ReservedObject {
    /** Key, path or identifier of the content at the provider. */
    readonly providerRef: string;
    /** Whatever the module wants to show about the file. */
    readonly providerData?: Record<string, unknown>;
}

/** How the client sends the content. */
export interface UploadGrant {
    readonly protocol: "tus" | "put" | "multipart";
    readonly url: string;
    readonly headers: Record<string, string>;
    readonly expiresAt: Date;
}

/** A version of the content the provider offers. */
export interface Rendition {
    readonly key: string;
    readonly kind: "original" | "video" | "audio";
    readonly mediaType?: string;
    readonly hasAudio: boolean;
    readonly hasVideo: boolean;
    readonly sizeBytes: number | null;
}

/** What the provider says about a file right now. */
export interface ObjectState {
    /** Whether the content is complete and can be read. */
    readonly ready: boolean;
    /** Whether the provider gave up processing it. */
    readonly failed?: boolean;
    readonly sizeBytes?: number | null;
    readonly mediaType?: string;
    readonly durationSeconds?: number | null;
    readonly sha256?: string | null;
    readonly providerData?: Record<string, unknown>;
}

/** A file found while listing a library. */
export interface ListedObject {
    readonly providerRef: string;
    readonly name: string;
    readonly folder: string | null;
    readonly mediaType: string;
    readonly sizeBytes: number | null;
    readonly state: ObjectState;
    readonly attachments: readonly ListedAttachment[];
    /** The renditions, when the listing already tells them; the original alone otherwise. */
    readonly renditions?: readonly Rendition[];
}

/** An attachment found while listing a library. */
export interface ListedAttachment {
    readonly kind: string;
    readonly key: string;
    readonly language: string | null;
    readonly label: string | null;
    readonly providerRef: string;
    readonly mediaType: string;
    readonly sizeBytes: number;
    readonly sha256: string | null;
}

/** One page of a listing. */
export interface ListedPage {
    readonly items: readonly ListedObject[];
    /** Where the next page starts; null on the last one. */
    readonly next: string | null;
}

/** Content read from the provider. */
export interface ObjectContent {
    readonly stream: Readable;
    readonly sizeBytes: number | null;
    readonly mediaType: string;
}

/** An attachment to store. */
export interface AttachmentContent {
    readonly kind: string;
    readonly key: string;
    readonly content: Buffer;
    readonly mediaType: string;
    readonly language: string | null;
    readonly label: string | null;
}

/** The file a provider notice is about. */
export interface ProviderNotice {
    readonly providerRef: string;
}
