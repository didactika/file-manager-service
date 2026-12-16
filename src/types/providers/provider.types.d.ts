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

/**
 * The words of a provider: how it calls what the service keeps of it. What is
 * the provider's own leaves the service under these names, never under generic ones.
 */
export interface ProviderTerms {
    /** Name of the block that holds what is the provider's own, in a library and in a file. */
    readonly block: string;
    /** What the provider calls what identifies a library in it: a bucket, a container, a library id. */
    readonly library: string;
    /** What the provider calls what identifies a file in it: a key, a blob, a video id. */
    readonly file: string;
}

/** Where a library is at its provider and how it is used, as a block says it. */
export interface LibraryPlace {
    /** What identifies the library at the provider; undefined when the block does not name it. */
    readonly externalId: string | undefined;
    /** The rest of the block: the settings of the module, not yet checked. */
    readonly settings: Record<string, unknown>;
}

/** A provider module, as the API describes it. */
export interface ProviderDescription {
    /** Its name, as a library names its provider. */
    readonly provider: string;
    /** Its name for people. */
    readonly title: string;
    /** The name of its block in a library and in a file. */
    readonly block: string;
    /** What it can do. */
    readonly capabilities: Capability[];
    /** How a library of it is registered: the field that identifies it at the provider and the JSON Schema of its block. */
    readonly library: { identifier: string; schema: Record<string, unknown> };
    /** How a file of it is told: the field of its block that identifies it at the provider. */
    readonly file: { identifier: string };
    /** The credentials a library of it takes. */
    readonly credentials: { name: string; required: boolean }[];
}

/** A library as a provider module sees it: its identifier, its settings and its resolved credentials. */
export interface LibraryContext {
    /** What identifies the library at the provider; it also names it in the record of the calls. */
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
    /** Height of the picture in pixels, when the provider tells it; lets a lighter rendition be told apart when its size is unknown. */
    readonly height?: number | null;
}

/** What the provider says about a file right now. */
export interface ObjectState {
    /** Whether the content is complete and can be read. */
    readonly ready: boolean;
    /** Whether the content has arrived, even if the provider is still preparing it; when ready, it has. */
    readonly received?: boolean;
    /** Whether the provider gave up taking or preparing it, which is final. */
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
    /** Whether a person or a program made it, as the provider tells it. */
    readonly origin: "manual" | "generated";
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
    /** The bytes the stream carries, when known: the whole content, or the range when there is one. */
    readonly sizeBytes: number | null;
    readonly mediaType: string;
    /** The range the stream carries, when only a range of the content was read. */
    readonly range?: ContentRange;
}

/**
 * One range of bytes a client asks for, as `Range` says it: from a first
 * position to a last one or to the end, or the last `suffix` bytes.
 */
export type ByteRangeRequest = { readonly start: number; readonly end: number | null } | { readonly suffix: number };

/** The first and the last position of a range of a content whose size is known, both included. */
export interface ResolvedRange {
    readonly start: number;
    readonly end: number;
}

/** A range of a content as it is sent: its positions, both included, and the size of the whole when known. */
export interface ContentRange {
    readonly start: number;
    readonly end: number;
    readonly total: number | null;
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
