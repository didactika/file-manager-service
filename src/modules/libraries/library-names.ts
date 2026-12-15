import type { LibraryName } from "../../types/libraries/libraries.types";

/**
 * How a library is named outside the service: by its provider and by what
 * identifies it there, which together are one library and no other.
 */
export default class LibraryNames {
    /**
     * The name of a library, from anything that carries it.
     *
     * @param library - A row, or a name.
     * @returns The name alone.
     */
    public static of(library: LibraryName): LibraryName {
        return { provider: library.provider, externalId: library.externalId };
    }

    /**
     * The name in one piece, as access lists and the audit log write it:
     * `<provider>/<external id>`.
     *
     * @param library - The library.
     * @returns The name in one piece.
     */
    public static path(library: LibraryName): string {
        return `${library.provider}/${library.externalId}`;
    }

    /**
     * The name as a part of an address, each piece encoded.
     *
     * @param library - The library.
     * @returns The two segments.
     */
    public static segments(library: LibraryName): string {
        return `${encodeURIComponent(library.provider)}/${encodeURIComponent(library.externalId)}`;
    }
}
