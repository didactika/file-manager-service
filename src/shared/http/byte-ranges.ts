import type { ByteRangeRequest, ContentRange, ResolvedRange } from "../../types/providers/provider.types";

/** One range of bytes, as RFC 9110 writes it: `bytes=<first>-[<last>]` or `bytes=-<suffix>`. */
const SINGLE_RANGE = /^bytes=(?:(\d+)-(\d*)|-(\d+))$/i;

/** The largest offset taken, so that every number stays exact. */
const MAX_OFFSET = Number.MAX_SAFE_INTEGER;

/**
 * Ranges of bytes of a content, as `Range` asks for them and `Content-Range`
 * tells them (RFC 9110, section 14).
 *
 * Only one range is served. A header that is not one valid range of bytes
 * (another unit, several ranges, a last position before the first) is
 * ignored, and the whole content is sent, as the standard allows.
 */
export default class ByteRanges {
    /**
     * Reads a `Range` header.
     *
     * @param header - The header, when the request has one.
     * @returns The range asked for, or null when there is none to serve.
     */
    public static parse(header: string | string[] | undefined): ByteRangeRequest | null {
        const value = Array.isArray(header) ? (header.length === 1 ? header[0] : undefined) : header;
        const match = value ? SINGLE_RANGE.exec(value.trim()) : null;

        if (!match) return null;

        if (match[3] !== undefined) {
            const suffix = Number(match[3]);

            return suffix <= MAX_OFFSET ? { suffix } : null;
        }

        const start = Number(match[1]);
        const end = match[2] ? Number(match[2]) : null;

        if (start > MAX_OFFSET || (end !== null && (end > MAX_OFFSET || end < start))) return null;

        return { start, end };
    }

    /**
     * The positions a range covers in a content of a known size.
     *
     * @param range - The range asked for.
     * @param size - The size of the content, in bytes.
     * @returns The first and last positions, or null when the range covers no byte of it.
     */
    public static resolve(range: ByteRangeRequest, size: number): ResolvedRange | null {
        if ("suffix" in range) return range.suffix === 0 || size === 0 ? null : { start: Math.max(0, size - range.suffix), end: size - 1 };
        if (range.start >= size) return null;

        return { start: range.start, end: Math.min(range.end ?? size - 1, size - 1) };
    }

    /**
     * The `Range` header that asks another server for a range.
     *
     * @param range - The range.
     * @returns The header value.
     */
    public static header(range: ByteRangeRequest | ResolvedRange): string {
        if ("suffix" in range) return `bytes=-${range.suffix}`;

        return `bytes=${range.start}-${range.end ?? ""}`;
    }

    /**
     * Reads the `Content-Range` of an answer of another server.
     *
     * @param header - The header.
     * @returns The range sent and the size of the whole, or null when it says no range.
     */
    public static readContentRange(header: string | null): ContentRange | null {
        const match = header ? /^bytes (\d+)-(\d+)\/(\d+|\*)$/i.exec(header.trim()) : null;

        if (!match) return null;

        return { start: Number(match[1]), end: Number(match[2]), total: match[3] === "*" ? null : Number(match[3]) };
    }

    /**
     * Reads the size an answer `416` tells, as `Content-Range: bytes *\/<size>`.
     *
     * @param header - The header.
     * @returns The size, or null when it does not tell it.
     */
    public static readUnsatisfied(header: string | null): number | null {
        const match = header ? /^bytes \*\/(\d+)$/i.exec(header.trim()) : null;

        return match ? Number(match[1]) : null;
    }

    /**
     * The `Content-Range` of a range sent.
     *
     * @param range - The range.
     * @returns The header value.
     */
    public static contentRange(range: ContentRange): string {
        return `bytes ${range.start}-${range.end}/${range.total ?? "*"}`;
    }
}
