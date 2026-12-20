import { Readable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { RenditionPicker } from "../../src/modules/grants/rendition-picker";
import { ProviderCallDeadline } from "../../src/modules/providers/core/provider-call-deadline";
import { ProviderError } from "../../src/modules/providers/core/provider.error";
import { ProblemError } from "../../src/shared/http/problem.error";
import type { LibraryResolver } from "../../src/modules/libraries/library.resolver";
import type { FileWithLibrary } from "../../src/types/files/files.types";
import type { Rendition } from "../../src/types/providers/provider.types";

describe("the rendition a grant for audio reads", () => {
    const file = { uuid: "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", providerRef: "lessons/lesson-01", library: {} } as unknown as FileWithLibrary;
    const video = (height: number, hasAudio = true): Rendition => ({ key: `${height}p`, kind: "video", hasAudio, hasVideo: true, sizeBytes: null, height });
    const original: Rendition = { key: "original", kind: "original", hasAudio: true, hasVideo: true, sizeBytes: 9_000_000 };

    /**
     * A picker over a provider of no particular kind, which knows only how to read.
     *
     * @param answers - What reading each rendition does; one left out gives its content.
     * @returns The picker, and the reads it made.
     */
    const pickerOver = (answers: Record<string, () => Promise<never>>) => {
        const read = vi.fn(async (_library: unknown, _ref: string, rendition: string) => await (answers[rendition]?.() ?? Promise.resolve({ stream: Readable.from(["x"]), sizeBytes: 1, mediaType: "video/mp4" })));
        const resolver = { openRow: vi.fn(async () => ({ row: {}, context: {}, provider: { read } })) } as unknown as LibraryResolver;

        return { picker: new RenditionPicker(resolver), read, asked: () => read.mock.calls.map((call) => call[2]) };
    };

    const missing = async (): Promise<never> => await Promise.reject(ProblemError.notFound("Content"));
    const failing = async (): Promise<never> => await Promise.reject(new ProviderError("example-store", "read", true, undefined, 502));

    it("is the lightest that can be read, whatever the provider and however the lighter ones fail", async () => {
        const { picker, asked, read } = pickerOver({ "240p": missing, "360p": failing });

        expect((await picker.lightestWithAudio(file, [original, video(720), video(240), video(480), video(360), video(144, false)]))?.key).toBe("480p");
        expect(asked()).toEqual(["240p", "360p", "480p"]);
        expect(read).toHaveBeenLastCalledWith({}, "lessons/lesson-01", "480p", { start: 0, end: 0 });
    });

    it("is the original when nothing derived from it can be read, and the lightest when nothing can", async () => {
        expect((await pickerOver({ "240p": missing, "360p": failing }).picker.lightestWithAudio(file, [original, video(240), video(360)]))?.key).toBe("original");
        expect((await pickerOver({ "240p": failing, "360p": failing, original: failing }).picker.lightestWithAudio(file, [original, video(240), video(360)]))?.key).toBe("240p");
    });

    it("reads nothing when there is nothing to choose", async () => {
        const { picker, read } = pickerOver({ original: missing });

        expect((await picker.lightestWithAudio(file, [original]))?.key).toBe("original");
        expect(await picker.lightestWithAudio(file, [video(240, false)])).toBeUndefined();
        expect(read).not.toHaveBeenCalled();
    });

    it("stops with the work that asks instead of trying the rest", async () => {
        const controller = new AbortController();
        const { picker, asked } = pickerOver({ "240p": async () => {
            controller.abort(new Error("The job ran past its deadline"));

            return await Promise.reject(controller.signal.reason as Error);
        } });

        await expect(ProviderCallDeadline.under(controller.signal, async () => await picker.lightestWithAudio(file, [video(240), video(360)]))).rejects.toThrow("The job ran past its deadline");
        expect(asked()).toEqual(["240p"]);
    });
});
