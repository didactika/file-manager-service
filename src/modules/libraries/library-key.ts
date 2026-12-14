/**
 * The key of a library: the short name it is known by in routes, events and
 * access lists. It is chosen when the library is registered and never changes.
 */
export default class LibraryKey {
    /** How many numbered keys are tried when the plain one is taken. */
    private static readonly ATTEMPTS = 20;

    /**
     * The key a name gives: lower case, without accents, anything that is not
     * a letter or a digit turned into a hyphen.
     *
     * @param name - The name of the library.
     * @returns A key of 2 to 56 characters, which leaves room for a number.
     */
    public static fromName(name: string): string {
        const slug = name
            .normalize("NFKD")
            .replace(/[̀-ͯ]/g, "")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .slice(0, 56)
            .replace(/^-+|-+$/g, "");

        return slug.length >= 2 ? slug : ["library", slug].filter(Boolean).join("-");
    }

    /**
     * The keys to try for a name, in order: the plain one, then numbered ones.
     *
     * @param name - The name of the library.
     * @returns The keys.
     */
    public static candidates(name: string): string[] {
        const base = LibraryKey.fromName(name);

        return [base, ...Array.from({ length: LibraryKey.ATTEMPTS - 1 }, (_unused, index) => `${base}-${index + 2}`)];
    }
}
