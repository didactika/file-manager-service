import { Transform, pipeline, type Readable } from "node:stream";

/**
 * A watchdog over the bytes of a transfer made by a client library of a
 * provider (the SDKs of S3, Google Cloud Storage and Azure), which, unlike
 * `fetch`, offer no timeout for a body that stops moving.
 *
 * It starts when it is made. Every chunk that passes through a stream it
 * watches puts it back; when none passes for its time, it aborts its signal,
 * which the call is made with, and destroys the streams it watches with a
 * `TimeoutError`, so that a provider that stalls mid-body, or a client whose
 * upload stalls on the way to it, frees the request, the connection and the
 * job instead of holding them for ever. It stops once a download it watches
 * ends, or when told: an upload ends when the answer to it arrives, which only
 * the caller knows.
 */
export class IdleWatch {
    private readonly controller = new AbortController();

    private timer: NodeJS.Timeout | null = null;

    private readonly watched = new Set<Transform>();

    /**
     * Starts the watch.
     *
     * @param idleMs - How long without a byte is too long.
     * @param what - What the transfer is, for the reason of the abort.
     */
    public constructor(
        private readonly idleMs: number,
        private readonly what: string,
    ) {
        this.touch();
    }

    /**
     * The signal to make the call with: aborted when no byte moved for too long.
     *
     * @returns The signal.
     */
    public get signal(): AbortSignal {
        return this.controller.signal;
    }

    /**
     * The signal of the watch joined with another one, aborted when either is.
     *
     * @param other - The other signal, such as the one of the attempt.
     * @returns The joined signal.
     */
    public joined(other: AbortSignal | undefined): AbortSignal {
        return other ? AbortSignal.any([this.signal, other]) : this.signal;
    }

    /**
     * A stream that gives what the given one gives, under the watch: each
     * chunk puts the watch back, and the watch destroys both when it fires.
     * Destroying the returned stream destroys the given one, and stops the
     * watch when nothing else is watched.
     *
     * @param source - The stream to watch.
     * @param endsTransfer - Whether the end of the stream is the end of the transfer, as for a download, and stops the watch; for an upload the watch goes on until the caller stops it.
     * @returns The watched stream, to read instead of the given one.
     */
    public watch(source: Readable, endsTransfer = true): Readable {
        const meter = new Transform({
            transform: (chunk: Buffer, _encoding, done) => {
                this.touch();
                done(null, chunk);
            },
            flush: (done) => {
                if (endsTransfer) this.stop();
                else this.touch();

                done();
            },
        });

        this.watched.add(meter);
        pipeline(source, meter, (error) => {
            this.watched.delete(meter);

            if (error && this.watched.size === 0) this.stop();
        });

        return meter;
    }

    /** Stops the watch: nothing is aborted any more. */
    public stop(): void {
        if (this.timer) clearTimeout(this.timer);

        this.timer = null;
    }

    private touch(): void {
        if (this.controller.signal.aborted) return;

        this.stop();
        this.timer = setTimeout(() => this.fire(), this.idleMs);
        this.timer.unref();
    }

    private fire(): void {
        const reason = new DOMException(`${this.what}: no byte moved for ${this.idleMs} ms`, "TimeoutError");

        this.timer = null;
        this.controller.abort(reason);

        for (const meter of this.watched) meter.destroy(reason);
    }
}
