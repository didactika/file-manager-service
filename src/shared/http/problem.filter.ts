import { Catch, HttpException, Logger, type ArgumentsHost, type ExceptionFilter } from "@nestjs/common";
import { ZodError } from "zod";
import { ProblemError } from "./problem.error";
import type { ReplyLike } from "../../types/http/http.types";
import type { RequestLike } from "../../types/http/problem.types";

/**
 * Writes every error as `application/problem+json`: a known error with its own
 * status and code, a validation error as 400 with the first problem found, and
 * anything else as a 500 that says nothing about the inside.
 */
@Catch()
export class ProblemFilter implements ExceptionFilter {
    private readonly logger = new Logger(ProblemFilter.name);

    /**
     * @param baseUrl - The public address of the service; problem types live under it.
     */
    public constructor(private readonly baseUrl: string) {}

    /**
     * Answers the error.
     *
     * @param error - Whatever was thrown.
     * @param host - The request context.
     */
    public catch(error: unknown, host: ArgumentsHost): void {
        const reply = host.switchToHttp().getResponse<ReplyLike>();
        const request = host.switchToHttp().getRequest<RequestLike>();
        const problem = this.toProblem(error);

        if (problem.status >= 500) {
            this.logger.error(`${request.url ?? "?"}: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
        }

        if (error instanceof ProblemError && error.retryAfterSeconds !== undefined) reply.header("retry-after", String(error.retryAfterSeconds));
        if (error instanceof ProblemError) for (const [name, value] of Object.entries(error.headers ?? {})) reply.header(name, value);

        ProblemFilter.write(reply, this.baseUrl, problem, error instanceof ProblemError ? error.extensions : undefined);
    }

    /**
     * Writes a problem as `application/problem+json`. Also used for what the
     * router refuses before any handler is found.
     *
     * @param reply - The reply.
     * @param baseUrl - The public address of the service; problem types live under it.
     * @param problem - The status, the code and the detail.
     * @param extensions - Members the problem adds to the standard ones.
     */
    public static write(reply: ReplyLike, baseUrl: string, problem: { status: number; code: string; detail?: string }, extensions?: Readonly<Record<string, unknown>>): void {
        reply
            .status(problem.status)
            .header("content-type", "application/problem+json")
            .send({
                type: `${baseUrl}/problems/${problem.code.replaceAll("_", "-")}`,
                title: ProblemFilter.title(problem.status),
                status: problem.status,
                code: problem.code,
                ...(problem.detail ? { detail: problem.detail } : {}),
                ...extensions,
            });
    }

    /**
     * Turns what was thrown into a status, a code and a detail.
     *
     * @param error - Whatever was thrown.
     * @returns The problem.
     */
    private toProblem(error: unknown): { status: number; code: string; detail?: string } {
        if (error instanceof ProblemError) return { status: error.status, code: error.code, detail: error.detail };

        if (error instanceof ZodError) {
            const issue = error.issues[0];
            const where = issue?.path.length ? `${issue.path.join(".")}: ` : "";

            return { status: 400, code: "invalid_request", detail: `${where}${issue?.message ?? "invalid"}` };
        }

        if (error instanceof HttpException) {
            const status = error.getStatus();
            const codes: Record<number, string> = { 400: "invalid_request", 401: "unauthorized", 403: "forbidden", 404: "not_found", 405: "method_not_allowed", 413: "payload_too_large", 414: "uri_too_long", 415: "unsupported_media_type" };

            return { status, code: codes[status] ?? "http_error", detail: status < 500 ? error.message : undefined };
        }

        return { status: 500, code: "internal_error" };
    }

    /**
     * The usual title of a status.
     *
     * @param status - The HTTP status.
     * @returns The title.
     */
    private static title(status: number): string {
        const titles: Record<number, string> = {
            400: "Invalid request",
            401: "Unauthorized",
            403: "Forbidden",
            404: "Not found",
            409: "Conflict",
            410: "Gone",
            412: "Precondition failed",
            413: "Payload too large",
            414: "URI too long",
            415: "Unsupported media type",
            416: "Range not satisfiable",
            422: "Unprocessable request",
            429: "Too many requests",
            501: "Not supported",
            502: "Provider error",
            503: "Unavailable",
        };

        return titles[status] ?? (status >= 500 ? "Internal error" : "Error");
    }
}
