import type { Rendition } from "../../types/providers/provider.types";

/**
 * Which rendition an order for `audio` reads: the lightest one that has audio.
 *
 * Audio-only renditions come first, then the renditions derived from the
 * original, then the original itself, which is the heaviest a provider keeps.
 * Within each group a known size goes first, the smallest first; a rendition
 * whose size the provider does not tell (Bunny's MP4 fallbacks) goes by the
 * height in its key (`play_240p` before `play_360p`). Without the groups the
 * original, the only rendition with a size, won over every lighter one. It is
 * the rule the captioning service applies on its own.
 */
export default class RenditionChoice {
    /**
     * The lightest rendition with audio.
     *
     * @param renditions - The renditions of the file.
     * @returns The rendition, or nothing when none has audio.
     */
    public static lightestWithAudio(renditions: readonly Rendition[]): Rendition | undefined {
        return renditions.filter((one) => one.hasAudio).sort((one, other) => RenditionChoice.compare(one, other))[0];
    }

    /**
     * Orders two renditions, the lighter first.
     *
     * @param one - A rendition.
     * @param other - Another.
     * @returns Negative when `one` is lighter.
     */
    private static compare(one: Rendition, other: Rendition): number {
        const group = RenditionChoice.group(one) - RenditionChoice.group(other);

        if (group !== 0) return group;
        if (one.sizeBytes !== null && other.sizeBytes !== null) return one.sizeBytes - other.sizeBytes;
        if (one.sizeBytes !== null) return -1;
        if (other.sizeBytes !== null) return 1;

        return RenditionChoice.height(one.key) - RenditionChoice.height(other.key);
    }

    private static group(rendition: Rendition): number {
        if (rendition.kind === "audio") return 0;

        return rendition.kind === "original" ? 2 : 1;
    }

    private static height(key: string): number {
        const match = /(\d+)p\b/.exec(key);

        return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
    }
}
