import { ProblemError } from "../../../shared/http/problem.error";

/**
 * A call to a provider that went wrong. The API answers it as a 502 without the
 * provider's own message, which can carry addresses or identifiers.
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
        super(502, "provider_error", `The provider ${provider} could not ${operation.replaceAll("_", " ")}.`);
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
