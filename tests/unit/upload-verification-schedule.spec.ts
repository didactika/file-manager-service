import { describe, expect, it } from "vitest";
import UploadVerificationSchedule from "../../src/modules/worker/upload-verification-schedule";

describe("when the worker looks again for the content of a new file", () => {
    const after = (seconds: number, intervalMs = 5000): number => UploadVerificationSchedule.delayMs(seconds * 1000, intervalMs);

    it("looks every few seconds at first and less often as time passes", () => {
        expect([after(0), after(119), after(120), after(899), after(900), after(3599), after(3600), after(86_400)]).toEqual([5000, 5000, 15_000, 15_000, 60_000, 60_000, 300_000, 300_000]);
    });

    it("keeps the same steps whatever the interval set", () => {
        expect([after(0, 2000), after(120, 2000), after(900, 2000), after(3600, 2000)]).toEqual([2000, 6000, 24_000, 120_000]);
    });
});
