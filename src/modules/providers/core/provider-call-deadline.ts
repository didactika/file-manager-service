import { AsyncLocalStorage } from "node:async_hooks";

/**
 * A deadline for every call to a provider made by a piece of work: a job of
 * the worker runs inside one, and a call that is still going when it passes is
 * aborted, so that no job holds its lease, its slot and a connection for ever
 * on a provider that stopped answering.
 *
 * The deadline travels with the asynchronous context, so the provider modules
 * and the code between them and the job need not pass it along.
 */
export class ProviderCallDeadline {
    private static readonly storage = new AsyncLocalStorage<AbortSignal>();

    /**
     * Runs work under a deadline.
     *
     * @param milliseconds - How long the work may take its provider calls.
     * @param work - The work.
     * @returns What the work returns.
     */
    public static async within<T>(milliseconds: number, work: () => Promise<T>): Promise<T> {
        return await ProviderCallDeadline.under(AbortSignal.timeout(milliseconds), work);
    }

    /**
     * Runs work under the signal of whoever runs it, such as the signal the
     * worker aborts when a job runs past its maximum runtime: every provider
     * call the work makes is aborted with it.
     *
     * @param signal - The signal.
     * @param work - The work.
     * @returns What the work returns.
     */
    public static async under<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
        return await ProviderCallDeadline.storage.run(signal, work);
    }

    /**
     * The signal of the deadline in force, if any.
     *
     * @returns The signal, aborted once the deadline passes.
     */
    public static signal(): AbortSignal | undefined {
        return ProviderCallDeadline.storage.getStore();
    }
}
