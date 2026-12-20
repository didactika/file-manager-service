import type { Rendition } from "../../types/providers/provider.types";

/**
 * In which order the renditions are tried for `audio`, in a grant asked for
 * through the API or the order `issue_read_grant`: the lightest one that has
 * audio first.
 *
 * Audio-only renditions come first, then the renditions derived from the
 * original, then the original itself, which is the heaviest a provider keeps.
 * Within each group a known size goes first, the smallest first; renditions
 * whose size the provider does not tell go by the height of their picture, the
 * lowest first, and those without either last. Only what every provider can
 * tell is looked at, never the names of the renditions. Without the groups an
 * original whose size is known won over lighter renditions whose size is not.
 */
export default class RenditionChoice {
    /**
     * The renditions with audio, the lightest first.
     *
     * @param renditions - The renditions of the file.
     * @returns Those with audio; empty when none has it.
     */
    public static withAudio(renditions: readonly Rendition[]): Rendition[] {
        return renditions.filter((one) => one.hasAudio).sort((one, other) => RenditionChoice.compare(one, other));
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

        return (one.height ?? Number.MAX_SAFE_INTEGER) - (other.height ?? Number.MAX_SAFE_INTEGER);
    }

    private static group(rendition: Rendition): number {
        if (rendition.kind === "audio") return 0;

        return rendition.kind === "original" ? 2 : 1;
    }
}
