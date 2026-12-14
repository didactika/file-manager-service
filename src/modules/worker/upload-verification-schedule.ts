/** How long after the creation of the file each rhythm lasts, and how many intervals apart its looks are. */
const STEPS: readonly { untilMs: number; intervals: number }[] = [
    { untilMs: 2 * 60_000, intervals: 1 },
    { untilMs: 15 * 60_000, intervals: 3 },
    { untilMs: 60 * 60_000, intervals: 12 },
];

/** How many intervals apart the looks are once the last step has passed. */
const LAST_INTERVALS = 60;

/**
 * When the worker looks again for the content of a new file. Content that is
 * going to arrive arrives soon, and whoever uploaded it is waiting: the worker
 * looks every `UPLOAD_VERIFICATION_INTERVAL_MS` for the first two minutes,
 * every three intervals until a quarter of an hour, every twelve until an hour
 * and every sixty after that, until `UPLOAD_VERIFICATION_MAX_HOURS`.
 */
export default class UploadVerificationSchedule {
    /**
     * The wait before the next look.
     *
     * @param elapsedMs - How long ago the file was created.
     * @param intervalMs - `UPLOAD_VERIFICATION_INTERVAL_MS`.
     * @returns The wait, in milliseconds.
     */
    public static delayMs(elapsedMs: number, intervalMs: number): number {
        const step = STEPS.find((one) => elapsedMs < one.untilMs);

        return intervalMs * (step?.intervals ?? LAST_INTERVALS);
    }
}
