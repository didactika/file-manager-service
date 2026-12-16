import { ProblemError } from "../../../shared/http/problem.error";

/** How long a client is told to wait before trying again after a passing failure of a provider, in seconds. */
const RETRY_AFTER_SECONDS = 5;

/**
 * A call to a provider that went wrong. The API answers it without the
 * provider's own message, which can carry addresses or identifiers: a passing
 * failure (a timeout, a 429, a 5xx) as 503 `provider_unavailable` with
 * `Retry-After`, any other (a 403 of a provider that refuses the service, a
 * 400) as 502 `provider_error`.
 */
export class ProviderError extends ProblemError {
    /**
     * @param provider - The provider module.
     * @param operation - What was asked of it.
     * @param retryable - Whether trying again may work (timeouts, 429, 5xx).
     * @param cause - What the provider answered, kept for the logs only.
     * @param providerStatus - The HTTP status the provider answered, when there was one.
     */
    public constructor(
        public readonly provider: string,
        public readonly operation: string,
        public readonly retryable: boolean,
        public override readonly cause?: unknown,
        public readonly providerStatus?: number,
    ) {
        super(retryable ? 503 : 502, retryable ? "provider_unavailable" : "provider_error", `The provider ${provider} could not ${operation.replaceAll("_", " ")}.`, retryable ? RETRY_AFTER_SECONDS : undefined);
        this.name = "ProviderError";
    }

    /**
     * Whether a status of a provider is worth trying again.
     *
     * @param status - The HTTP status.
     * @returns Whether it is.
     */
    public static retryableStatus(status: number): boolean {
        return status === 408 || status === 425 || status === 429 || status >= 500;
    }
}
