import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

/** How many pairs of library and address a process remembers at most. */
const REMEMBERED = 10_000;

/** The window the limit counts in, in milliseconds. */
const WINDOW_MS = 60_000;

/**
 * How many notices one address may send about one library: at most
 * `WEBHOOK_RATE_LIMIT_PER_MINUTE` a minute, counted by each process. Probing
 * the address of a library for its signature then costs the prober, not the
 * service: past the limit the notice is refused before its body is checked.
 */
@Injectable()
export class NoticeLimiter {
    private readonly limit: number;

    private readonly windows = new Map<string, { startedAt: number; count: number }>();

    public constructor(config: ConfigService) {
        this.limit = config.getOrThrow<number>("WEBHOOK_RATE_LIMIT_PER_MINUTE");
    }

    /**
     * Counts a notice and says whether it may be taken.
     *
     * @param library - The library, as `<provider>/<external id>`.
     * @param address - The address it came from.
     * @param now - The time, in milliseconds.
     * @returns Whether it may.
     */
    public take(library: string, address: string, now = Date.now()): boolean {
        const key = `${library} ${address}`;
        const window = this.windows.get(key);

        if (!window || now - window.startedAt >= WINDOW_MS) {
            if (this.windows.size >= REMEMBERED) this.windows.clear();

            this.windows.set(key, { startedAt: now, count: 1 });

            return true;
        }

        window.count += 1;

        return window.count <= this.limit;
    }
}
