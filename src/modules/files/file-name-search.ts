import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";

/** How long a process trusts what it found out about the index, in milliseconds. */
const RECHECK_MS = 10 * 60_000;

/**
 * How a list of files matches `q` against their names.
 *
 * With the trigram index of the names (`file_manager.file_name_idx`, built on
 * `pg_trgm`), a name matches when it contains `q` anywhere, whatever the case.
 * The migration skips that index when the database user may not create the
 * extension; without it, matching any part of a name would read every file of
 * the library, so a name matches only when it starts with `q`, whatever the
 * case. Each process looks for the index once every ten minutes, so an index
 * built by hand later is used without a restart.
 */
@Injectable()
export class FileNameSearch {
    private known: { trigram: boolean; at: number } | null = null;

    public constructor(private readonly prisma: PrismaService) {}

    /**
     * The condition on the name of a file for `q`.
     *
     * @param q - What the name is searched for.
     * @returns The condition.
     */
    public async condition(q: string): Promise<Prisma.FileWhereInput> {
        const text = FileNameSearch.literal(q);

        return (await this.hasTrigramIndex())
            ? { name: { contains: text, mode: "insensitive" } }
            : { name: { startsWith: text, mode: "insensitive" } };
    }

    /**
     * The text of `q` as a pattern that matches it literally: Prisma writes
     * `contains` and `startsWith` as `LIKE` without escaping, so `%` and `_`
     * would match any text and any character. They, and the backslash that
     * escapes them by default in PostgreSQL, are escaped here.
     *
     * @param q - What the name is searched for.
     * @returns The pattern.
     */
    public static literal(q: string): string {
        return q.replace(/[\\%_]/g, (character) => `\\${character}`);
    }

    /**
     * Whether the trigram index of the names exists.
     *
     * Raw SQL for correctness: only the catalogue of the database tells which
     * indexes it has.
     *
     * @returns Whether it does.
     */
    public async hasTrigramIndex(): Promise<boolean> {
        if (this.known && Date.now() - this.known.at < RECHECK_MS) return this.known.trigram;

        const [row] = await this.prisma.$queryRaw<{ found: boolean }[]>`
            SELECT EXISTS (
                SELECT 1 FROM "pg_catalog"."pg_indexes"
                WHERE "schemaname" = 'file_manager' AND "indexname" = 'file_name_idx'
            ) AS "found"`;

        this.known = { trigram: row?.found === true, at: Date.now() };

        return this.known.trigram;
    }

    /** Forgets what it found out, so that the next search looks for the index again. */
    public forget(): void {
        this.known = null;
    }
}
