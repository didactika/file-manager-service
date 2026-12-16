import type { z } from "zod";
import { ProblemError } from "../http/problem.error";

/**
 * Opaque page cursors: the position of the last item of a page, written as
 * base64url JSON. A client passes it back untouched.
 */
export default class CursorUtils {
    /**
     * Writes a cursor.
     *
     * @param position - The position to resume from.
     * @returns The cursor.
     */
    public static encode(position: Record<string, string>): string {
        return Buffer.from(JSON.stringify(position), "utf8").toString("base64url");
    }

    /**
     * Reads a cursor. A cursor is the client's to send back, so it is checked
     * as any other input: what it holds must be a position the list can start
     * from, or it is refused before it reaches a query.
     *
     * @param cursor - The cursor a client sent back.
     * @param position - The schema of the position.
     * @returns The position.
     * @throws ProblemError 400 when the cursor was not written by this service.
     */
    public static decode<T>(cursor: string, position: z.ZodType<T>): T {
        let value: unknown;

        try {
            value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
        } catch {
            throw ProblemError.invalid("cursor is not valid.");
        }

        const read = position.safeParse(value);

        if (read.success) return read.data;

        throw ProblemError.invalid("cursor is not valid.");
    }
}
