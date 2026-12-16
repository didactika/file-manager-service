import { Injectable, Logger, type OnApplicationShutdown } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../../../database/prisma.service";
import { ProblemError } from "../../../shared/http/problem.error";
import { Semaphore } from "../../../shared/utils/semaphore";
import { IdleWatch } from "./idle-watch";
import { ProviderCallDeadline } from "./provider-call-deadline";
import { ProviderError } from "./provider.error";
import type { ProviderCall, ProviderFetchInit } from "../../../types/providers/provider-calls.types";

const FLUSH_SIZE = 50;

const FLUSH_INTERVAL_MS = 1000;

const BASE_DELAY_MS = 250;

/** Bodies of these statuses carry nothing, and a response with one cannot be rebuilt around a body. */
const BODILESS_STATUSES = new Set([101, 204, 205, 304]);

/**
 * Every call to a provider goes through here: at most a number at once per
 * provider, tried again with growing waits when the failure is passing, and
 * written to `operations.provider_call` with its result and duration. The rows
 * are written in batches so that logging never slows the call down.
 *
 * No call waits for ever. A call about something (a listing, a state) is
 * given up after `PROVIDER_TIMEOUT_MS`: its signal is aborted, and the attempt
 * fails then even when the client library does not listen to it. A call that
 * moves content, which can rightly last hours, opts out of that limit and is
 * aborted instead when no byte moves either way for
 * `PROVIDER_IDLE_TIMEOUT_MS`, while it sends its body and while its answer is
 * read: `fetch` watches its own bodies, and the modules built on a client
 * library watch theirs with an {@link IdleWatch}. Any call made inside a
 * {@link ProviderCallDeadline} is also aborted when that deadline passes.
 */
@Injectable()
export class ProviderCallsService implements OnApplicationShutdown {
    private readonly logger = new Logger(ProviderCallsService.name);

    private readonly limits = new Map<string, Semaphore>();

    private readonly pending: Prisma.ProviderCallCreateManyInput[] = [];

    private timer: NodeJS.Timeout | null = null;

    private droppedRows = 0;

    public constructor(
        private readonly config: ConfigService,
        private readonly prisma: PrismaService,
    ) {}

    /**
     * Runs a call to a provider.
     *
     * @param call - What the call is.
     * @param task - The call itself, given the signal of its attempt: aborted when the attempt runs out of time or the deadline of its job passes.
     * @returns What the call returns.
     * @throws ProviderError when the call fails and trying again does not help.
     */
    public async run<T>(call: ProviderCall, task: (signal: AbortSignal | undefined) => Promise<T>): Promise<T> {
        const attempts = call.retry === false ? 1 : this.config.getOrThrow<number>("PROVIDER_MAX_ATTEMPTS");
        const timeoutMs = call.timeoutMs === undefined ? this.config.getOrThrow<number>("PROVIDER_TIMEOUT_MS") : call.timeoutMs;
        const limit = this.limitFor(call.provider);

        for (let attempt = 1; ; attempt++) {
            const startedAt = Date.now();

            try {
                ProviderCallDeadline.signal()?.throwIfAborted();

                const signals = [timeoutMs ? AbortSignal.timeout(timeoutMs) : null, ProviderCallDeadline.signal()].filter((one): one is AbortSignal => Boolean(one));
                const signal = signals.length > 1 ? AbortSignal.any(signals) : signals[0];
                const result = await limit.run(async () => await ProviderCallsService.bounded(task(signal), signal));

                this.record(call, "completed", startedAt, attempt);

                return result;
            } catch (error) {
                if (error instanceof ProblemError && !(error instanceof ProviderError)) {
                    this.record(call, "completed", startedAt, attempt);

                    throw error;
                }

                const failure = ProviderCallsService.asProviderError(call, error);

                this.record(call, "failed", startedAt, attempt, failure);

                if (!failure.retryable || attempt >= attempts) throw failure;

                await new Promise((resolve) => setTimeout(resolve, ProviderCallsService.delay(attempt, failure)));
            }
        }
    }

    /**
     * Makes an HTTP call to a provider and fails on any status that is not a
     * success or one of `accept`. A call with `timeoutMs` null moves content
     * and is bounded by the idle timeout instead of the total one.
     *
     * @param call - What the call is.
     * @param url - The address.
     * @param init - The request.
     * @returns The response; its body, when it streams, is still under the idle timeout.
     */
    public async fetch(call: ProviderCall, url: string, init: ProviderFetchInit = {}): Promise<Response> {
        const timeoutMs = init.timeoutMs === undefined ? this.config.getOrThrow<number>("PROVIDER_TIMEOUT_MS") : init.timeoutMs;
        const idleMs = timeoutMs === null ? this.config.getOrThrow<number>("PROVIDER_IDLE_TIMEOUT_MS") : null;

        return await this.run({ ...call, timeoutMs: null }, async () => {
            const idle = idleMs === null ? null : ProviderCallsService.idleWatch(idleMs, `${call.provider} ${call.operation}`);
            const signals = [timeoutMs ? AbortSignal.timeout(timeoutMs) : null, idle?.signal, init.signal, ProviderCallDeadline.signal()].filter((one): one is AbortSignal => Boolean(one));
            const body = idle && init.body instanceof ReadableStream ? init.body.pipeThrough(idle.meter()) : init.body;
            let response: Response;

            try {
                response = await fetch(url, { ...init, body, redirect: "manual", signal: signals.length > 0 ? AbortSignal.any(signals) : null });
            } catch (error) {
                idle?.stop();

                throw error;
            }

            if (response.ok || init.accept?.includes(response.status)) return idle ? ProviderCallsService.watched(response, idle) : response;

            const text = await response.text().catch(() => "");

            idle?.stop();

            throw new ProviderError(call.provider, call.operation, ProviderError.retryableStatus(response.status), new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`), response.status);
        });
    }

    /**
     * A watch over the bytes of a transfer made by a client library, which
     * aborts it after `PROVIDER_IDLE_TIMEOUT_MS` without one.
     *
     * @param call - The call it watches.
     * @returns The watch, already running.
     */
    public idleWatch(call: Pick<ProviderCall, "provider" | "operation">): IdleWatch {
        return new IdleWatch(this.config.getOrThrow<number>("PROVIDER_IDLE_TIMEOUT_MS"), `${call.provider} ${call.operation}`);
    }

    /**
     * The work of an attempt, given up when its signal is aborted, whether or
     * not the work listens to it.
     *
     * @param work - The work, already started.
     * @param signal - The signal of the attempt.
     * @returns What the work returns.
     * @throws The reason of the signal when it is aborted first.
     */
    private static async bounded<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
        if (!signal) return await work;

        return await new Promise<T>((resolve, reject) => {
            const abort = (): void => reject(signal.reason as Error);

            if (signal.aborted) abort();
            else signal.addEventListener("abort", abort, { once: true });

            work.then((value) => {
                signal.removeEventListener("abort", abort);
                resolve(value);
            }, (error: unknown) => {
                signal.removeEventListener("abort", abort);
                reject(error as Error);
            });
        });
    }

    /**
     * A watch that aborts a call when no byte has moved for a while.
     *
     * @param idleMs - How long without a byte is too long.
     * @param what - What the call is, for the reason of the abort.
     * @returns The signal it aborts, a meter that resets it on every chunk, and a way to stop it.
     */
    private static idleWatch(idleMs: number, what: string): { signal: AbortSignal; meter: () => TransformStream<Uint8Array, Uint8Array>; touch: () => void; stop: () => void } {
        const controller = new AbortController();
        let timer: NodeJS.Timeout | null = null;
        const stop = (): void => {
            if (timer) clearTimeout(timer);

            timer = null;
        };
        const touch = (): void => {
            stop();
            timer = setTimeout(() => controller.abort(new DOMException(`${what}: no byte moved for ${idleMs} ms`, "TimeoutError")), idleMs);
            timer.unref();
        };
        const meter = (): TransformStream<Uint8Array, Uint8Array> => new TransformStream<Uint8Array, Uint8Array>({
            transform(chunk, stream) {
                touch();
                stream.enqueue(chunk);
            },
        });

        touch();

        return { signal: controller.signal, meter, touch, stop };
    }

    /**
     * The response with its body under the idle watch, which stops once the body
     * has been read whole.
     *
     * @param response - The response.
     * @param idle - The watch of the call.
     * @returns The response to hand over.
     */
    private static watched(response: Response, idle: { meter: () => TransformStream<Uint8Array, Uint8Array>; touch: () => void; stop: () => void }): Response {
        if (!response.body || BODILESS_STATUSES.has(response.status)) {
            idle.stop();

            return response;
        }

        idle.touch();

        const finish = new TransformStream<Uint8Array, Uint8Array>({
            flush() {
                idle.stop();
            },
        });

        return new Response(response.body.pipeThrough(idle.meter()).pipeThrough(finish), { status: response.status, statusText: response.statusText, headers: response.headers });
    }

    /**
     * Writes the rows still waiting.
     *
     * @returns Resolves once they are written.
     */
    public async flush(): Promise<void> {
        if (this.timer) clearTimeout(this.timer);

        this.timer = null;

        const rows = this.pending.splice(0);

        if (rows.length === 0) return;

        await this.prisma.providerCall.createMany({ data: rows }).catch((error: unknown) => {
            this.droppedRows += rows.length;
            this.logger.warn(`Could not write ${rows.length} provider call rows: ${error instanceof Error ? error.message : String(error)}`);
        });
    }

    /**
     * How many rows of `operations.provider_call` this process could not write and dropped since it started.
     *
     * @returns The count.
     */
    public get dropped(): number {
        return this.droppedRows;
    }

    /** Writes what is left before the process ends. */
    public async onApplicationShutdown(): Promise<void> {
        await this.flush();
    }

    /**
     * The limit of calls at once of a provider.
     *
     * @param provider - The provider module.
     * @returns Its semaphore.
     */
    private limitFor(provider: string): Semaphore {
        let limit = this.limits.get(provider);

        if (!limit) {
            limit = new Semaphore(this.config.getOrThrow<number>("PROVIDER_MAX_CONCURRENCY"));
            this.limits.set(provider, limit);
        }

        return limit;
    }

    /**
     * Queues the row of a call and schedules the write.
     *
     * @param call - The call.
     * @param status - How it ended.
     * @param startedAt - When it started, in milliseconds.
     * @param attempt - Which attempt it was.
     * @param failure - The failure, when it failed.
     */
    private record(call: ProviderCall, status: "completed" | "failed", startedAt: number, attempt: number, failure?: ProviderError): void {
        this.pending.push({
            provider: call.provider,
            operation: call.operation,
            status,
            details: {
                library: call.library,
                ...(call.subject ? { subject: call.subject } : {}),
                attempt,
                durationMs: Date.now() - startedAt,
                ...(failure ? { error: ProviderCallsService.describe(failure), retryable: failure.retryable, ...(failure.providerStatus ? { providerStatus: failure.providerStatus } : {}) } : {}),
            },
        });

        if (this.pending.length >= FLUSH_SIZE) {
            void this.flush();
        } else if (!this.timer) {
            this.timer = setTimeout(() => void this.flush(), FLUSH_INTERVAL_MS);
            this.timer.unref();
        }
    }

    /**
     * Turns whatever a call threw into a provider error.
     *
     * @param call - The call.
     * @param error - What it threw.
     * @returns The provider error.
     */
    private static asProviderError(call: ProviderCall, error: unknown): ProviderError {
        if (error instanceof ProviderError) return error;

        const status = ProviderCallsService.statusOf(error);
        const name = error instanceof Error ? error.name : "";
        const passing = status !== undefined ? ProviderError.retryableStatus(status) : ["TimeoutError", "AbortError", "FetchError", "TypeError"].includes(name) || /ECONNRESET|ETIMEDOUT|ECONNREFUSED|EAI_AGAIN|socket hang up/i.test(String(error));

        return new ProviderError(call.provider, call.operation, passing, error, status);
    }

    /**
     * The HTTP status a client library attached to its error, when it did.
     *
     * @param error - The error.
     * @returns The status.
     */
    private static statusOf(error: unknown): number | undefined {
        if (typeof error !== "object" || error === null) return undefined;

        const record = error as { statusCode?: unknown; status?: unknown; code?: unknown; $metadata?: { httpStatusCode?: unknown } };
        const candidates = [record.$metadata?.httpStatusCode, record.statusCode, record.status, record.code];
        const status = candidates.find((value) => typeof value === "number" && value >= 100 && value < 600);

        return status as number | undefined;
    }

    /**
     * A short description of a failure for the log, without the provider's body.
     *
     * @param failure - The failure.
     * @returns The description.
     */
    private static describe(failure: ProviderError): string {
        const cause = failure.cause instanceof Error ? failure.cause.message : String(failure.cause ?? "");

        return cause.slice(0, 300);
    }

    /**
     * The wait before another attempt: growing, with jitter, and never shorter
     * than what the provider asked for.
     *
     * @param attempt - The attempt that failed.
     * @param failure - The failure.
     * @returns Milliseconds to wait.
     */
    private static delay(attempt: number, failure: ProviderError): number {
        const asked = failure.providerStatus === 429 ? 1000 : 0;
        const growing = BASE_DELAY_MS * 2 ** (attempt - 1);

        return Math.max(asked, Math.floor(growing / 2 + Math.random() * growing));
    }
}
