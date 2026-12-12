import { Injectable, Logger, type OnApplicationShutdown } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../../../database/prisma.service";
import { ProblemError } from "../../../shared/http/problem.error";
import { Semaphore } from "../../../shared/utils/semaphore";
import { ProviderError } from "./provider.error";

/** A call about to be made to a provider. */
export interface ProviderCall {
    /** The provider module. */
    readonly provider: string;
    /** What is asked, in snake_case: `put_object`, `list_videos`… */
    readonly operation: string;
    /** The library, `<provider>:<external_id>`. */
    readonly library: string;
    /** The file or task the call is about, when there is one. */
    readonly subject?: string | null;
    /** Whether to try again on a retryable failure; false for calls that stream a body. */
    readonly retry?: boolean;
}

/** Options of an HTTP call to a provider. */
export interface ProviderFetchInit extends RequestInit {
    /** Abort after this long; none for transfers of content. */
    readonly timeoutMs?: number | null;
    /** Statuses that are an answer, not an error (a 404 when looking for something). */
    readonly accept?: readonly number[];
}

const FLUSH_SIZE = 50;

const FLUSH_INTERVAL_MS = 1000;

const BASE_DELAY_MS = 250;

/**
 * Every call to a provider goes through here: at most a number at once per
 * provider, tried again with growing waits when the failure is passing, and
 * written to `operations.webservice_log` with its result and duration. The rows
 * are written in batches so that logging never slows the call down.
 */
@Injectable()
export class ProviderCallsService implements OnApplicationShutdown {
    private readonly logger = new Logger(ProviderCallsService.name);

    private readonly limits = new Map<string, Semaphore>();

    private readonly pending: Prisma.WebserviceLogCreateManyInput[] = [];

    private timer: NodeJS.Timeout | null = null;

    public constructor(
        private readonly config: ConfigService,
        private readonly prisma: PrismaService,
    ) {}

    /**
     * Runs a call to a provider.
     *
     * @param call - What the call is.
     * @param task - The call itself.
     * @returns What the call returns.
     * @throws ProviderError when the call fails and trying again does not help.
     */
    public async run<T>(call: ProviderCall, task: () => Promise<T>): Promise<T> {
        const attempts = call.retry === false ? 1 : this.config.getOrThrow<number>("PROVIDER_MAX_ATTEMPTS");
        const limit = this.limitFor(call.provider);

        for (let attempt = 1; ; attempt++) {
            const startedAt = Date.now();

            try {
                const result = await limit.run(task);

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
     * Makes an HTTP call to a provider, with a timeout, and fails on any status
     * that is not a success or one of `accept`.
     *
     * @param call - What the call is.
     * @param url - The address.
     * @param init - The request.
     * @returns The response.
     */
    public async fetch(call: ProviderCall, url: string, init: ProviderFetchInit = {}): Promise<Response> {
        const timeoutMs = init.timeoutMs === undefined ? this.config.getOrThrow<number>("PROVIDER_TIMEOUT_MS") : init.timeoutMs;

        return await this.run(call, async () => {
            const response = await fetch(url, {
                ...init,
                redirect: "manual",
                signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : init.signal,
            });

            if (response.ok || init.accept?.includes(response.status)) return response;

            const body = await response.text().catch(() => "");

            throw new ProviderError(call.provider, call.operation, ProviderError.retryableStatus(response.status), new Error(`HTTP ${response.status}: ${body.slice(0, 300)}`), response.status);
        });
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

        await this.prisma.webserviceLog.createMany({ data: rows }).catch((error: unknown) => {
            this.logger.warn(`Could not write ${rows.length} provider call rows: ${error instanceof Error ? error.message : String(error)}`);
        });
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
            webserviceName: `${call.provider}.${call.operation}`,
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
