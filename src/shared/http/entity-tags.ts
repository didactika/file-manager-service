/**
 * The conditions of a request on the entity tag of what it acts on, as
 * RFC 9110 (section 13.1) evaluates `If-Match` and `If-None-Match`.
 *
 * A header is `*` or a list of entity tags separated by commas: `"<tag>"`,
 * `W/"<tag>"` for a weak one, or the bare tag, which is taken as if it were
 * quoted. `If-Match` compares strongly, so a weak tag never matches it;
 * `If-None-Match` compares weakly.
 */
export default class EntityTags {
    /**
     * Whether `If-Match` lets the request go on: always without the header;
     * with `*`, when the object exists; otherwise, when its tag is one of the
     * list.
     *
     * @param header - The header.
     * @param current - The tag of the object now, without quotes; null when it exists without one; undefined when it does not exist.
     * @returns Whether it does.
     */
    public static ifMatch(header: string | undefined, current: string | null | undefined): boolean {
        if (header === undefined || header.trim() === "") return true;
        if (current === undefined) return false;
        if (header.trim() === "*") return true;

        return current !== null && EntityTags.list(header).some((tag) => !tag.weak && tag.value === current);
    }

    /**
     * Whether `If-None-Match` lets the request go on: always without the
     * header; with `*`, when the object does not exist; otherwise, when its
     * tag is none of the list.
     *
     * @param header - The header.
     * @param current - The tag of the object now, without quotes; null when it exists without one; undefined when it does not exist.
     * @returns Whether it does.
     */
    public static ifNoneMatch(header: string | undefined, current: string | null | undefined): boolean {
        if (header === undefined || header.trim() === "") return true;
        if (header.trim() === "*") return current === undefined;
        if (current === undefined || current === null) return true;

        return !EntityTags.list(header).some((tag) => tag.value === current);
    }

    /**
     * The tags of a header.
     *
     * @param header - A list of entity tags.
     * @returns Each tag, with whether it is weak.
     */
    private static list(header: string): { weak: boolean; value: string }[] {
        return header.split(",").map((one) => one.trim()).filter((one) => one.length > 0).map((one) => {
            const weak = one.startsWith("W/");
            const quoted = weak ? one.slice(2) : one;

            return { weak, value: quoted.replace(/^"(.*)"$/, "$1") };
        });
    }
}
