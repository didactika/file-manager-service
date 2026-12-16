/** How a file changed after reading its provider. */
export type StateOutcome = "available" | "processing" | "updated" | "unchanged" | "pending" | "gone" | "failed";

/**
 * Why a file failed, from a fixed list:
 *
 * - `provider_processing_failed`: the provider took the content and gave up preparing it;
 * - `upload_rejected`: the provider refused the content sent through the service.
 */
export type FileFailureReason = "provider_processing_failed" | "upload_rejected";

/** The renditions of a file as they are kept in its row. */
export interface StoredRendition {
    readonly key: string;
    readonly kind: "original" | "video" | "audio";
    readonly media_type?: string;
    readonly has_audio: boolean;
    readonly has_video: boolean;
    readonly size_bytes: number | null;
    readonly height?: number | null;
}
