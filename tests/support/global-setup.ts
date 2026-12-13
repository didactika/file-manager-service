import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "pg";

/**
 * Creates a database of its own for this run, applies the migrations, writes a
 * master key, and removes both at the end. Nothing is shared between runs.
 *
 * `TEST_DATABASE_ADMIN_URL` names the server; the containers of
 * `tests/compose.yaml` are used when it is not set.
 *
 * @returns The teardown.
 */
export default async function setup(): Promise<() => Promise<void>> {
    const admin = process.env.TEST_DATABASE_ADMIN_URL ?? "postgresql://postgres:postgres@127.0.0.1:55432/postgres";
    const name = `file_manager_test_${randomBytes(4).toString("hex")}`;
    const url = new URL(admin);
    const client = new Client({ connectionString: admin });

    await client.connect();
    await client.query(`CREATE DATABASE "${name}"`);
    await client.end();

    url.pathname = `/${name}`;

    const directory = mkdtempSync(path.join(tmpdir(), "file-manager-tests-"));
    const masterKey = path.join(directory, "master.key");

    writeFileSync(masterKey, randomBytes(32).toString("base64"));

    process.env.TEST_DATABASE_URL = url.toString();
    process.env.TEST_DIRECTORY = directory;
    process.env.TEST_MASTER_KEY_FILE = masterKey;

    execFileSync(process.platform === "win32" ? "npx.cmd" : "npx", ["prisma", "migrate", "deploy"], {
        env: { ...process.env, DATABASE_URL: url.toString() },
        stdio: "pipe",
        shell: process.platform === "win32",
    });

    return async () => {
        const drop = new Client({ connectionString: admin });

        await drop.connect();
        await drop.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
        await drop.end();
        rmSync(directory, { recursive: true, force: true });
    };
}
