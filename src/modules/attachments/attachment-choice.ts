import type { Attachment } from "@prisma/client";
import type { NamedAttachment } from "../../types/attachments/attachments.types";

/**
 * Which attachment of a file the order `read_attachment` reads.
 *
 * Named by its key, it is the attachment of that kind and key. Named by its
 * language, it is the first attachment of that kind in that language, whatever
 * the case of the tag; when there is none, the first whose primary subtag (what
 * comes before the first `-`) is the one asked, so that `es` finds `es-MX` and
 * `pt-PT` finds `pt-BR`. "First" is by key, ascending. When the order names an
 * origin, only the attachments of that origin count, by key and by language.
 */
export default class AttachmentChoice {
    /**
     * The attachment an order names.
     *
     * @param attachments - The attachments of the file.
     * @param named - The attachment, as the order names it.
     * @returns The attachment, or nothing when none matches.
     */
    public static of<Row extends Pick<Attachment, "kind" | "key" | "language" | "origin">>(attachments: readonly Row[], named: NamedAttachment): Row | undefined {
        const candidates = attachments
            .filter((one) => one.kind === named.kind && (named.origin === undefined || one.origin === named.origin))
            .sort((one, other) => (one.key < other.key ? -1 : one.key > other.key ? 1 : 0));

        if (named.key !== undefined) return candidates.find((one) => one.key === named.key);
        if (named.language === undefined) return undefined;

        const asked = named.language.toLowerCase();
        const primary = AttachmentChoice.primaryOf(asked);

        return candidates.find((one) => one.language?.toLowerCase() === asked)
            ?? candidates.find((one) => one.language !== null && AttachmentChoice.primaryOf(one.language.toLowerCase()) === primary);
    }

    /**
     * The attachment an order names, in one line for the logs: `kind/key`, or
     * `kind@language` when it is named by its language.
     *
     * @param named - The attachment, as the order names it.
     * @returns The line.
     */
    public static describe(named: NamedAttachment): string {
        return named.key === undefined ? `${named.kind}@${named.language ?? ""}` : `${named.kind}/${named.key}`;
    }

    private static primaryOf(language: string): string {
        return language.split("-")[0]!;
    }
}
