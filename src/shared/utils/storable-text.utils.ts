/** The character PostgreSQL cannot keep in `text` nor in `jsonb`. */
const NUL = "\u0000";

/** Half of a surrogate pair: broken UTF-16, which PostgreSQL refuses to keep in `jsonb`. */
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

/** What a character that cannot be kept is written as when a text has to be kept anyway. */
const REPLACEMENT = "\uFFFD";

/**
 * The text of values that come from outside and end in the database.
 *
 * PostgreSQL refuses NUL characters in `text` and in `jsonb`, and broken
 * UTF-16 (half of a surrogate pair) in `jsonb`: a value that carries either
 * fails the statement that writes it, which a caller would see as a 500, a
 * consumer as a message it can never store. Such a value is refused where it
 * comes in, and when it has to be kept anyway (the copy of a message the inbox
 * keeps, the echo of an order that is refused) the character is replaced by
 * U+FFFD.
 *
 * Both walk the value without recursion, so that a deeply nested body cannot
 * exhaust the stack.
 */
export default class StorableText {
    /** Why a text that cannot be kept is refused. */
    public static readonly MESSAGE = "must be text without NUL characters or broken UTF-16";

    /**
     * Whether a text can be kept as it is.
     *
     * @param value - The text.
     * @returns Whether it can.
     */
    public static is(value: string): boolean {
        return !value.includes(NUL) && !LONE_SURROGATE.test(value);
    }

    /**
     * Whether every string and key of a value can be kept as it is.
     *
     * @param value - A value read from JSON, a query or an address.
     * @returns Whether they can.
     */
    public static within(value: unknown): boolean {
        return !StorableText.unstorable(value);
    }

    /**
     * Whether a value has a NUL character or broken UTF-16 in any of its strings or keys.
     *
     * @param value - The value.
     * @returns Whether it does.
     */
    private static unstorable(value: unknown): boolean {
        const pending: unknown[] = [value];

        while (pending.length > 0) {
            const next = pending.pop();

            if (typeof next === "string") {
                if (!StorableText.is(next)) return true;
            } else if (Array.isArray(next)) {
                for (const item of next) pending.push(item);
            } else if (StorableText.isPlain(next)) {
                for (const [key, item] of Object.entries(next)) {
                    if (!StorableText.is(key)) return true;

                    pending.push(item);
                }
            }
        }

        return false;
    }

    /**
     * A copy of a value with every NUL character and every half of a surrogate
     * pair of its strings and keys replaced by U+FFFD; the value itself when it
     * has none.
     *
     * @param value - The value.
     * @returns The value, safe to keep in the database.
     */
    public static cleaned<T>(value: T): T {
        if (StorableText.within(value)) return value;

        return StorableText.copy(value) as T;
    }

    /**
     * A text that can be kept: well-formed, without NUL characters.
     *
     * @param value - The text.
     * @returns The text with those characters replaced by U+FFFD.
     */
    private static storableCopy(value: string): string {
        return value.replace(new RegExp(LONE_SURROGATE.source, "g"), REPLACEMENT).replaceAll(NUL, REPLACEMENT);
    }

    /**
     * Copies a value replacing what cannot be kept.
     *
     * @param value - The value.
     * @returns The copy.
     */
    private static copy(value: unknown): unknown {
        const root: { value: unknown } = { value: undefined };
        const pending: { source: unknown; assign: (copied: unknown) => void }[] = [{ source: value, assign: (copied) => { root.value = copied; } }];

        while (pending.length > 0) {
            const { source, assign } = pending.pop()!;

            if (typeof source === "string") {
                assign(StorableText.storableCopy(source));
            } else if (Array.isArray(source)) {
                const target: unknown[] = new Array<unknown>(source.length);

                assign(target);
                source.forEach((item, index) => pending.push({ source: item, assign: (copied) => { target[index] = copied; } }));
            } else if (StorableText.isPlain(source)) {
                const target: Record<string, unknown> = {};

                assign(target);

                for (const [key, item] of Object.entries(source)) {
                    pending.push({ source: item, assign: (copied) => { target[StorableText.storableCopy(key)] = copied; } });
                }
            } else {
                assign(source);
            }
        }

        return root.value;
    }

    /**
     * Whether a value is an object read from JSON, and not a stream, a buffer
     * or a date.
     *
     * @param value - The value.
     * @returns Whether it is.
     */
    private static isPlain(value: unknown): value is Record<string, unknown> {
        if (value === null || typeof value !== "object") return false;

        const prototype = Object.getPrototypeOf(value) as unknown;

        return prototype === Object.prototype || prototype === null;
    }
}
