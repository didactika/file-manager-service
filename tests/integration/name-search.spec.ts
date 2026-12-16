import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaService } from "../../src/database/prisma.service";
import { FileNameSearch } from "../../src/modules/files/file-name-search";
import { createTestApplication, resetDatabase, writeKeys } from "../support/test-application";
import type { TestKey } from "../support/types/test-application.types";

const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? "postgresql://postgres:postgres@127.0.0.1:55432/postgres";

/** The statements of the migration that create the trigram extension and the index of the names. */
const TRIGRAM_STATEMENTS = (readFileSync(path.join(process.cwd(), "src", "database", "prisma", "migrations", "20261216100000_clear_statuses", "migration.sql"), "utf8").match(/^DO \$\$[\s\S]*?^END \$\$;/gm) ?? []).join("\n");

describe("the search of files by name", () => {
    let app: NestFastifyApplication;
    let admin: TestKey;

    beforeAll(async () => {
        admin = (await writeKeys([{ id: "admin" }])).admin!;
        app = await createTestApplication();
    });

    afterAll(async () => {
        await app.close();
    });

    beforeEach(async () => {
        await resetDatabase(app);
        await app.inject({ method: "POST", url: "/v1/libraries/local", headers: { ...admin.header, "content-type": "application/json" }, payload: JSON.stringify({ name: "Media", local: { directory: "media" } }) });

        for (const name of ["Lesson one.mp4", "Second lesson.mp4"]) {
            await app.inject({ method: "POST", url: "/v1/libraries/local/media/files", headers: { ...admin.header, "content-type": "application/json" }, payload: JSON.stringify({ name, media_type: "video/mp4" }) });
        }
    });

    const names = async (q: string): Promise<string[]> => {
        const response = await app.inject({ method: "GET", url: `/v1/libraries/local/media/files?q=${encodeURIComponent(q)}`, headers: admin.header });

        return (response.json() as { data: { name: string }[] }).data.map((file) => file.name).sort();
    };

    it("matches any part of a name with the trigram index, and the start of a name without it", async () => {
        const search = app.get(FileNameSearch);
        const prisma = app.get(PrismaService);

        search.forget();
        expect(await names("LESSON")).toEqual(["Lesson one.mp4", "Second lesson.mp4"]);

        await prisma.$executeRawUnsafe(`DROP INDEX "file_manager"."file_name_idx"`);

        try {
            search.forget();
            expect(await names("lesson")).toEqual(["Lesson one.mp4"]);
            expect(await names("second L")).toEqual(["Second lesson.mp4"]);
        } finally {
            await prisma.$executeRawUnsafe(`CREATE INDEX "file_name_idx" ON "file_manager"."file" USING GIN ("name" "file_manager".gin_trgm_ops)`);
            search.forget();
        }
    });

    it("skips the trigram index with a notice when the user may not create the extension, and builds it where the extension already is", async () => {
        const suffix = randomBytes(4).toString("hex");
        const database = `file_manager_trgm_${suffix}`;
        const role = `file_manager_migrator_${suffix}`;
        const root = new Client({ connectionString: ADMIN_URL });

        await root.connect();
        await root.query(`CREATE ROLE "${role}" LOGIN PASSWORD 'example-password'`);
        await root.query(`CREATE DATABASE "${database}"`);

        const url = new URL(ADMIN_URL);

        url.pathname = `/${database}`;

        const owner = new Client({ connectionString: url.toString() });
        const migrator = new Client({ connectionString: Object.assign(new URL(url.toString()), { username: role, password: "example-password" }).toString() });
        const notices: string[] = [];
        const index = async (): Promise<string | null> => ((await owner.query<{ indexdef: string }>(`SELECT "indexdef" FROM "pg_catalog"."pg_indexes" WHERE "schemaname" = 'file_manager' AND "indexname" = 'file_name_idx'`)).rows[0]?.indexdef ?? null);

        try {
            await owner.connect();
            await owner.query(`REVOKE CREATE ON DATABASE "${database}" FROM PUBLIC`);
            await owner.query(`CREATE SCHEMA "file_manager" AUTHORIZATION "${role}"`);
            await owner.query(`CREATE TABLE "file_manager"."file" ("id" BIGSERIAL PRIMARY KEY, "name" VARCHAR(1024) NOT NULL)`);
            await owner.query(`ALTER TABLE "file_manager"."file" OWNER TO "${role}"`);
            await migrator.connect();
            migrator.on("notice", (notice) => notices.push(notice.message ?? ""));

            expect(TRIGRAM_STATEMENTS).toContain("CREATE EXTENSION IF NOT EXISTS pg_trgm");
            await expect(migrator.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA "file_manager"`)).rejects.toMatchObject({ code: "42501" });

            await migrator.query(TRIGRAM_STATEMENTS);

            expect(notices.some((notice) => notice.includes("pg_trgm could not be created"))).toBe(true);
            expect(await index()).toBeNull();

            await owner.query(`CREATE EXTENSION pg_trgm WITH SCHEMA "public"`);
            await migrator.query(TRIGRAM_STATEMENTS);

            expect(await index()).toMatch(/USING gin \(name (public\.)?gin_trgm_ops\)/);
        } finally {
            await migrator.end().catch(() => undefined);
            await owner.end().catch(() => undefined);
            await root.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
            await root.query(`DROP ROLE IF EXISTS "${role}"`);
            await root.end();
        }
    });
});
