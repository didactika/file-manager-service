import type { Rendition } from "../../types/providers/provider.types";

/**
 * Which rendition an order for `audio` reads: the lightest one that has audio.
 * Audio-only renditions come first, then the smallest size; a rendition whose
 * size is unknown goes after every one whose size is known. It is the rule the
 * captioning service applied on its own before it could ask for it.
 */
export default class RenditionChoice {
    /**
     * The lightest rendition with audio.
     *
     * @param renditions - The renditions of the file.
     * @returns The rendition, or nothing when none has audio.
     */
    public static lightestWithAudio(renditions: readonly Rendition[]): Rendition | undefined {
        const weight = (one: Rendition): number => (one.kind === "audio" ? 0 : 1) * 1e15 + (one.sizeBytes ?? 1e14);

        return renditions.filter((one) => one.hasAudio).sort((one, other) => weight(one) - weight(other))[0];
    }
}
