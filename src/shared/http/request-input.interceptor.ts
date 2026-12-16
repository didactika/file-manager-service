import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Observable } from "rxjs";
import type { Readable } from "node:stream";
import StorableText from "../utils/storable-text.utils";
import { ProblemError } from "./problem.error";
import { STREAM_BODY } from "./stream-body.decorator";
import type { InputRequest } from "../../types/http/http.types";

/**
 * Checks what every request brings before its handler reads it, once the
 * caller is known:
 *
 * - no text of the address, the query or a JSON body has a NUL character or
 *   broken UTF-16, which the database cannot keep (400 `invalid_request`),
 *   instead of failing the statement that would write it;
 * - a route that takes JSON gets JSON: a body of another type sent to it is
 *   answered with 415 `unsupported_media_type`, instead of being read as if it
 *   were an empty object. Routes marked with `@StreamBody()` read their body
 *   themselves, whatever its type.
 */
@Injectable()
export class RequestInputInterceptor implements NestInterceptor {
    public constructor(private readonly reflector: Reflector) {}

    /**
     * Checks the request.
     *
     * @param context - The request.
     * @param next - The handler.
     * @returns The answer of the handler.
     * @throws ProblemError 400 or 415 when the request does not pass.
     */
    public intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
        const request = context.switchToHttp().getRequest<InputRequest>();
        const streamed = RequestInputInterceptor.isStream(request.body);

        if (!this.reflector.getAllAndOverride<boolean>(STREAM_BODY, [context.getHandler(), context.getClass()]) && RequestInputInterceptor.hasBody(request) && !RequestInputInterceptor.isJson(request.headers["content-type"])) {
            if (streamed) (request.body as Readable).resume();

            throw new ProblemError(415, "unsupported_media_type", "Send the body as application/json.");
        }

        if (!StorableText.within({ ...(request.params as object | undefined) }) || !StorableText.within({ ...(request.query as object | undefined) }) || (!streamed && !StorableText.within(request.body))) {
            throw ProblemError.invalid(`Text ${StorableText.MESSAGE}.`);
        }

        return next.handle();
    }

    /**
     * Whether a body was left as a stream, because it is not JSON.
     *
     * @param body - The body.
     * @returns Whether it was.
     */
    private static isStream(body: unknown): boolean {
        return body !== null && typeof body === "object" && typeof (body as Readable).pipe === "function";
    }

    /**
     * Whether a media type is the JSON the server parses: `application/json`.
     *
     * @param header - The `Content-Type` header.
     * @returns Whether it is.
     */
    private static isJson(header: string | string[] | undefined): boolean {
        const type = (Array.isArray(header) ? header[0] : header)?.split(";")[0]?.trim().toLowerCase() ?? "";

        return type === "application/json";
    }

    /**
     * Whether the request carries a body at all: a declared length above zero,
     * or a body sent in chunks.
     *
     * @param request - The request.
     * @returns Whether it does.
     */
    private static hasBody(request: InputRequest): boolean {
        const length = Number(request.headers["content-length"] ?? 0);

        return length > 0 || request.headers["transfer-encoding"] !== undefined;
    }
}
