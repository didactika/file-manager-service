/** A call about to be made to a provider. */
export interface ProviderCall {
    /** The provider module. */
    readonly provider: string;
    /** What is asked, in snake_case: `put_object`, `list_videos`… */
    readonly operation: string;
    /** What identifies the library at the provider. */
    readonly library: string;
    /** The file or task the call is about, when there is one. */
    readonly subject?: string | null;
    /** Whether to try again on a retryable failure; false for calls that stream a body. */
    readonly retry?: boolean;
    /**
     * Give up on an attempt after this long, whether or not the client library
     * listens to the signal it is given; `PROVIDER_TIMEOUT_MS` when omitted. Null for a
     * call that moves content, which can rightly last hours and is bounded by an
     * idle watch of its bytes instead.
     */
    readonly timeoutMs?: number | null;
}

/** Options of an HTTP call to a provider. */
export interface ProviderFetchInit extends RequestInit {
    /** Abort after this long; null for transfers of content, which are aborted after `PROVIDER_IDLE_TIMEOUT_MS` without a byte instead. */
    readonly timeoutMs?: number | null;
    /** Statuses that are an answer, not an error (a 404 when looking for something). */
    readonly accept?: readonly number[];
}
