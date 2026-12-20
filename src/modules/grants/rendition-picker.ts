import { Injectable, Logger } from "@nestjs/common";
import { LibraryResolver } from "../libraries/library.resolver";
import { ProviderCallDeadline } from "../providers/core/provider-call-deadline";
import RenditionChoice from "./rendition-choice";
import type { FileWithLibrary } from "../../types/files/files.types";
import type { OpenLibrary } from "../../types/libraries/library-resolver.types";
import type { Rendition } from "../../types/providers/provider.types";

/** How long a rendition may take to give its first byte before the next one is tried, in milliseconds. */
const PROBE_TIMEOUT_MS = 5_000;

/**
 * Picks the rendition a grant for `audio` reads: the lightest one with audio
 * that can be read now. A provider can list a rendition it does not serve, such
 * as one whose encoding was left broken, so each candidate is read by one byte,
 * the lightest first, until one answers.
 *
 * Reading is what every provider module can do, so this works the same with
 * all of them. A file with a single candidate is not read: there is nothing to
 * choose. When none answers the lightest is given all the same, and whoever
 * reads it sees the failure of the provider.
 */
@Injectable()
export class RenditionPicker {
    private readonly logger = new Logger(RenditionPicker.name);

    public constructor(private readonly resolver: LibraryResolver) {}

    /**
     * The lightest rendition with audio that can be read.
     *
     * @param file - The file.
     * @param renditions - Its renditions.
     * @returns The rendition, or nothing when none has audio.
     */
    public async lightestWithAudio(file: FileWithLibrary, renditions: readonly Rendition[]): Promise<Rendition | undefined> {
        const candidates = RenditionChoice.withAudio(renditions);

        if (candidates.length < 2) return candidates[0];

        const library = await this.resolver.openRow(file.library);

        for (const candidate of candidates) {
            if (await this.readable(library, file, candidate)) return candidate;
        }

        this.logger.warn(`No rendition with audio of the file ${file.uuid} can be read now; the lightest, ${candidates[0]!.key}, is given.`);

        return candidates[0];
    }

    /**
     * Whether a rendition gives its first byte. Any failure means no, except
     * that of the work that asks, such as a job past its deadline, which is
     * thrown.
     *
     * @param library - The open library of the file.
     * @param file - The file.
     * @param rendition - The rendition.
     * @returns Whether it can be read.
     */
    private async readable(library: OpenLibrary, file: FileWithLibrary, rendition: Rendition): Promise<boolean> {
        const outer = ProviderCallDeadline.signal();
        const signal = AbortSignal.any([AbortSignal.timeout(PROBE_TIMEOUT_MS), ...(outer ? [outer] : [])]);

        try {
            const content = await ProviderCallDeadline.under(signal, async () => await library.provider.read(library.context, file.providerRef, rendition.key, { start: 0, end: 0 }));

            content.stream.on("error", () => undefined).destroy();

            return true;
        } catch (error) {
            outer?.throwIfAborted();
            this.logger.warn(`The rendition ${rendition.key} of the file ${file.uuid} cannot be read, the next one is tried: ${error instanceof Error ? error.message : String(error)}`);

            return false;
        }
    }
}
