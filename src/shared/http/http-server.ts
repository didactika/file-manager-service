import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import qs from "qs";
import { ProblemFilter } from "./problem.filter";
import SecurityHeaders from "./security-headers";
import type { FastifyError, FastifyReply } from "fastify";
import type { ReplyLike } from "../../types/http/http.types";

/**
 * The longest segment of an address the router takes, encoded. The longest
 * one the contract has is `external_id`, 255 characters, and a character
 * outside ASCII takes up to 12 encoded (`%F0%9F%93%9A`): a library with such
 * an identifier must still be reachable.
 */
const MAX_SEGMENT_LENGTH = 255 * 12;

/** How many values one query parameter may repeat, as the longest list of the contract (`uuid`, 200). */
const MAX_QUERY_LIST = 200;

/**
 * How the HTTP server of the API is built, the same for the process that
 * serves it and for the tests, so that what the tests check is what runs.
 */
export default class HttpServer {
    /**
     * The Fastify adapter: query strings read by `qs`, with lists as long as
     * the contract allows; segments as long as the contract allows; the body
     * limit; and the errors of the router itself answered as every other error,
     * in `application/problem+json`.
     *
     * @returns The adapter.
     */
    public static adapter(): FastifyAdapter {
        return new FastifyAdapter({
            routerOptions: {
                querystringParser: (query: string) => qs.parse(query, { arrayLimit: MAX_QUERY_LIST }),
                maxParamLength: MAX_SEGMENT_LENGTH,
            },
            bodyLimit: Number(process.env.BODY_LIMIT_BYTES ?? 16 * 1024 * 1024),
            trustProxy: process.env.TRUST_PROXY === "true",
            frameworkErrors: (error: FastifyError, _request: unknown, reply: FastifyReply) => {
                const status = error.statusCode ?? 400;

                ProblemFilter.write(reply as unknown as ReplyLike, process.env.PUBLIC_BASE_URL ?? "", { status, code: status === 414 ? "uri_too_long" : "invalid_request", detail: status === 414 ? "A segment of the address is too long." : "The address is not valid." });
            },
        });
    }

    /**
     * What the application adds to Fastify once built: bodies that are not
     * JSON reach their handler as a stream, so that content uploaded through
     * the service is never held in memory (JSON keeps its own parser and its
     * body limit), and every answer carries the security headers.
     *
     * @param app - The HTTP application, before it listens.
     */
    public static prepare(app: NestFastifyApplication): void {
        app.getHttpAdapter().getInstance().addContentTypeParser("*", (_request: unknown, payload: unknown, done: (error: null, body: unknown) => void) => done(null, payload));
        SecurityHeaders.apply(app);
    }
}
