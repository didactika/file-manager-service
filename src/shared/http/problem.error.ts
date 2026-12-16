/**
 * An error the API answers with a known status and a stable code, written as
 * `application/problem+json`. Anything else that escapes a handler is answered
 * as a 500 without details.
 */
export class ProblemError extends Error {
    /**
     * @param status - The HTTP status.
     * @param code - The stable, machine-readable code.
     * @param detail - What happened, for a person; never internal data.
     * @param retryAfterSeconds - When trying again may work, written as `Retry-After`.
     * @param extensions - Members the problem adds to the standard ones, such as the `reason` of a gone grant.
     */
    public constructor(
        public readonly status: number,
        public readonly code: string,
        public readonly detail?: string,
        public readonly retryAfterSeconds?: number,
        public readonly extensions?: Readonly<Record<string, unknown>>,
    ) {
        super(detail ?? code);
        this.name = "ProblemError";
    }

    /**
     * The request does not match the contract.
     *
     * @param detail - What is wrong.
     * @returns The error.
     */
    public static invalid(detail: string): ProblemError {
        return new ProblemError(400, "invalid_request", detail);
    }

    /**
     * The object does not exist, or the identity may not see it: both answer the
     * same, so that nobody learns what exists by asking.
     *
     * @param what - What was looked for.
     * @returns The error.
     */
    public static notFound(what: string): ProblemError {
        return new ProblemError(404, "not_found", `${what} not found.`);
    }

    /**
     * The object existed and no longer works, or no longer exists.
     *
     * @param code - The stable code.
     * @param reason - Why, as a short code the client can branch on.
     * @param detail - Why, for a person.
     * @returns The error.
     */
    public static gone(code: string, reason: string, detail: string): ProblemError {
        return new ProblemError(410, code, detail, undefined, { reason });
    }

    /**
     * The identity lacks a scope.
     *
     * @param scope - The scope needed.
     * @returns The error.
     */
    public static forbidden(scope: string): ProblemError {
        return new ProblemError(403, "insufficient_scope", `This operation needs the scope ${scope}.`);
    }

    /**
     * The state of the object does not allow the operation.
     *
     * @param code - The stable code.
     * @param detail - Why.
     * @returns The error.
     */
    public static conflict(code: string, detail: string): ProblemError {
        return new ProblemError(409, code, detail);
    }

    /**
     * A condition of the request (`If-Match`, `If-None-Match`) does not hold.
     *
     * @param detail - Which one.
     * @returns The error.
     */
    public static preconditionFailed(detail: string): ProblemError {
        return new ProblemError(412, "precondition_failed", detail);
    }

    /**
     * The provider of the library cannot do this.
     *
     * @param capability - The capability that is missing.
     * @param provider - The provider module.
     * @returns The error.
     */
    public static notSupported(capability: string, provider: string): ProblemError {
        return new ProblemError(501, "not_supported", `The provider ${provider} does not offer ${capability}.`);
    }

    /**
     * The request is understood but cannot be done as asked.
     *
     * @param code - The stable code.
     * @param detail - Why.
     * @returns The error.
     */
    public static unprocessable(code: string, detail: string): ProblemError {
        return new ProblemError(422, code, detail);
    }
}
