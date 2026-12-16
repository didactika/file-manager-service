/**
 * Compares JSON values by what they hold, not by how they were written.
 *
 * PostgreSQL keeps a `jsonb` object with its keys in its own order (shorter
 * keys first), so a value read back from the database and the same value
 * built in code give different texts to `JSON.stringify`. Compared as texts,
 * every renditions list and every block of provider data a synchronisation
 * read looked changed, and every file of an unchanged library was written
 * again on every synchronisation.
 */
export default class JsonEquality {
    /**
     * Whether two JSON values hold the same data: objects whatever the order
     * of their keys, arrays in their order. A key whose value is `undefined`
     * counts as absent, as it does once stored.
     *
     * @param one - A value.
     * @param other - Another value.
     * @returns Whether they are equal.
     */
    public static same(one: unknown, other: unknown): boolean {
        return JSON.stringify(JsonEquality.canonical(one)) === JSON.stringify(JsonEquality.canonical(other));
    }

    /**
     * A copy of a value with the keys of every object sorted.
     *
     * @param value - The value.
     * @returns The copy.
     */
    private static canonical(value: unknown): unknown {
        if (Array.isArray(value)) return value.map((item) => JsonEquality.canonical(item));
        if (value === null || typeof value !== "object" || value instanceof Date) return value;

        return Object.fromEntries(Object.entries(value as Record<string, unknown>)
            .filter(([, item]) => item !== undefined)
            .sort(([one], [other]) => (one < other ? -1 : one > other ? 1 : 0))
            .map(([key, item]) => [key, JsonEquality.canonical(item)]));
    }
}
