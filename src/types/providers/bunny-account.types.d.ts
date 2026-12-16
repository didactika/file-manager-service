import type { LibraryReferenceBody } from "../events/event.types";

/** The settings of the Bunny account, read from the environment when the API starts. */
export interface BunnyAccountSettingsValues {
    /** The account API key, resolved when it is a `secret:<name>` reference; null when it is not set. */
    readonly accessKey: string | null;
    /** The address of the account API. */
    readonly apiUrl: string;
}

/** A video library as the Bunny account API describes it. */
export interface BunnyAccountVideoLibrary {
    readonly Id: number;
    readonly Name: string;
    readonly ApiKey?: string;
    /** The key Bunny signs the notices of the library with. */
    readonly ReadOnlyApiKey?: string;
    /** The address Bunny sends the notices of the library to. */
    readonly WebhookUrl?: string | null;
    readonly PullZoneId?: number;
    readonly StorageZoneId?: number;
}

/** A storage zone as the Bunny account API describes it. */
export interface BunnyAccountStorageZone {
    readonly Id: number;
    readonly Name: string;
    readonly Password?: string;
    readonly StorageHostname?: string;
    readonly PullZones?: readonly { readonly Id: number; readonly Name: string }[];
}

/** A video library of the account, as `GET /v1/providers/bunny-stream/video-libraries` lists it. */
export interface BunnyVideoLibrarySummary {
    /** Its Bunny library id, `bunny_stream.library_id` of its library here. */
    readonly id: string;
    /** Its name at Bunny. */
    readonly name: string;
    /** Its library here when it is registered, as every file names its library; null when it is not. */
    readonly library: LibraryReferenceBody | null;
}
