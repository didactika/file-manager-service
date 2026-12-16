import { ConfigService } from "@nestjs/config";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import EnvironmentValidator from "../../src/config/environment.validator";
import MediaTypes from "../../src/modules/providers/core/media-types";
import BunnyToken from "../../src/modules/providers/bunny/bunny-token";
import { SecretStore } from "../../src/modules/secrets/secret-store.service";
import { AddressGuard } from "../../src/shared/utils/address-guard";
import CursorUtils from "../../src/shared/utils/cursor.utils";
import StorableText from "../../src/shared/utils/storable-text.utils";
import { StorableInbox } from "../../src/modules/events/storable-inbox";
import { FileCursorSchema } from "../../src/shared/http/api.schemas";
import DatabaseUrlUtils from "../../src/shared/utils/database-url.utils";
import { Semaphore } from "../../src/shared/utils/semaphore";
import { ExtensionModules } from "../../src/modules/extensions/extension-modules";

describe("the secret store", () => {
    const directory = mkdtempSync(path.join(tmpdir(), "file-manager-secrets-"));
    const keyFile = path.join(directory, "master.key");

    writeFileSync(keyFile, randomBytes(32).toString("base64"));
    writeFileSync(path.join(directory, "api-key"), "value-from-a-file\n");

    const store = async (): Promise<SecretStore> => {
        const secrets = new SecretStore(new ConfigService({ SECRET_MASTER_KEY_FILE: keyFile, SECRETS_DIR: directory }));

        await secrets.onModuleInit();

        return secrets;
    };

    it("encrypts so that the value is not readable and decrypts it back", async () => {
        const secrets = await store();
        const sealed = secrets.encrypt("a credential of a provider");

        expect(sealed.toString("utf8")).not.toContain("credential");
        expect(secrets.decrypt(sealed)).toBe("a credential of a provider");
        expect(secrets.encrypt("same").equals(secrets.encrypt("same"))).toBe(false);
    });

    it("refuses a value that was changed", async () => {
        const secrets = await store();
        const sealed = secrets.encrypt("value");

        sealed.writeUInt8(sealed.readUInt8(sealed.length - 1) ^ 1, sealed.length - 1);

        expect(() => secrets.decrypt(sealed)).toThrow();
    });

    it("reads references from the secret directory and nothing outside it", async () => {
        const secrets = await store();

        expect(SecretStore.referenceOf("secret:api-key")).toBe("api-key");
        expect(SecretStore.referenceOf("secret:../etc/passwd")).toBeNull();
        expect(SecretStore.referenceOf("plain value")).toBeNull();
        await expect(secrets.resolve("api-key")).resolves.toBe("value-from-a-file");
        await expect(secrets.resolve("missing")).rejects.toMatchObject({ code: "secret_not_found" });
    });

    it("refuses a master key that is not 32 bytes", async () => {
        const bad = path.join(directory, "bad.key");

        writeFileSync(bad, randomBytes(16).toString("base64"));

        await expect(new SecretStore(new ConfigService({ SECRET_MASTER_KEY_FILE: bad })).onModuleInit()).rejects.toThrow("32 random bytes");
    });
});

describe("the address guard", () => {
    const guard = new AddressGuard([], false);

    it("refuses private, loopback and link-local addresses and non-HTTPS ones", async () => {
        for (const address of ["https://127.0.0.1/a", "https://10.0.0.5/a", "https://169.254.169.254/latest", "https://[::1]/a", "https://192.168.1.1/a", "http://media.example.org/a", "https://user:pass@media.example.org/a"]) {
            await expect(guard.check(address)).rejects.toMatchObject({ status: 422 });
        }
    });

    it("tells private addresses from public ones", () => {
        expect(AddressGuard.isPrivate("172.16.0.1")).toBe(true);
        expect(AddressGuard.isPrivate("100.64.0.1")).toBe(true);
        expect(AddressGuard.isPrivate("::ffff:10.0.0.1")).toBe(true);
        expect(AddressGuard.isPrivate("fd00::1")).toBe(true);
        expect(AddressGuard.isPrivate("93.184.216.34")).toBe(false);
    });

    it("keeps to the allowed hosts when there is a list", async () => {
        await expect(new AddressGuard(["media.example.org"], true).check("https://other.example.org/a")).rejects.toMatchObject({ code: "source_host_not_allowed" });
        await expect(new AddressGuard(["media.example.org"], true).check("https://media.example.org/a")).resolves.toBeInstanceOf(URL);
    });
});

describe("the environment", () => {
    const base = { DATABASE_URL: "postgresql://u:p@db.example.org:5432/files", PUBLIC_BASE_URL: "https://files.example.org", SECRET_MASTER_KEY_FILE: "/run/secrets/master" };

    it("gives defaults and turns lists and flags into values", () => {
        const values = EnvironmentValidator.validate("api", { ...base, AUTH_KEYS_FILE: "/run/secrets/keys.json", CORS_ORIGINS: "https://a.example.org, https://b.example.org", EVENTS_ENABLED: "false" });

        expect(values).toMatchObject({ APP_PORT: 3000, EVENT_NAMESPACE: "file-manager", EVENTS_ENABLED: false, CORS_ORIGINS: ["https://a.example.org", "https://b.example.org"], PROVIDERS: ["local", "s3", "gcs", "azure-blob", "webdav", "bunny-stream", "bunny-storage"] });
    });

    it("fails at once, listing every problem, when it is not usable", () => {
        expect(() => EnvironmentValidator.validate("api", { DATABASE_URL: "mysql://x", PUBLIC_BASE_URL: "nope", SECRET_MASTER_KEY_FILE: "/k" })).toThrow(/DATABASE_URL[\s\S]*PUBLIC_BASE_URL/);
        expect(() => EnvironmentValidator.validate("api", base)).toThrow("set AUTH_KEYS_FILE, AUTH_JWT_ISSUER or both");
        expect(() => EnvironmentValidator.validate("api", { ...base, AUTH_JWT_ISSUER: "https://issuer.example.org" })).toThrow("AUTH_JWT_AUDIENCE is required");
        expect(() => EnvironmentValidator.validate("api", { ...base, AUTH_KEYS_FILE: "/k", PROVIDERS: "local,ftp" })).toThrow("PROVIDERS");
        expect(() => EnvironmentValidator.validate("api", { ...base, AUTH_KEYS_FILE: "/k", EVENT_NAMESPACE: "Bad Namespace" })).toThrow("EVENT_NAMESPACE");
    });

    it("asks each runtime only for what it uses", () => {
        expect(EnvironmentValidator.validate("publisher", { DATABASE_URL: base.DATABASE_URL, RABBITMQ_URL: "amqps://u:p@broker.example.org/vhost" })).toMatchObject({ EVENT_EXCHANGE: "events" });
        expect(() => EnvironmentValidator.validate("publisher", { DATABASE_URL: base.DATABASE_URL })).toThrow("RABBITMQ_URL");
    });
});

describe("the database pool", () => {
    const withEnvironment = <T>(values: Record<string, string | undefined>, run: () => T): T => {
        const saved = Object.fromEntries(Object.keys(values).map((name) => [name, process.env[name]]));

        for (const [name, value] of Object.entries(values)) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }

        try {
            return run();
        } finally {
            for (const [name, value] of Object.entries(saved)) {
                if (value === undefined) delete process.env[name];
                else process.env[name] = value;
            }
        }
    };

    it("gives the pg pool the limit and the wait of DB_CONNECTION_LIMIT and DB_POOL_TIMEOUT", () => {
        const options = withEnvironment({ DB_CONNECTION_LIMIT: "25", DB_POOL_TIMEOUT: "5" }, () => DatabaseUrlUtils.poolOptions("postgresql://u:p@db.example.org:5432/files?connection_limit=3&pool_timeout=9"));

        expect(options).toMatchObject({ max: 25, connectionTimeoutMillis: 5000 });
    });

    it("falls back to the parameters of the connection string, then to the defaults", () => {
        const unset = { DB_CONNECTION_LIMIT: undefined, DB_POOL_TIMEOUT: undefined };

        expect(withEnvironment(unset, () => DatabaseUrlUtils.poolOptions("postgresql://u:p@db.example.org:5432/files?connection_limit=3&pool_timeout=0"))).toMatchObject({ max: 3, connectionTimeoutMillis: 0 });
        expect(withEnvironment(unset, () => DatabaseUrlUtils.poolOptions("postgresql://u:p@db.example.org:5432/files"))).toMatchObject({ max: 10, connectionTimeoutMillis: 20_000 });
        expect(withEnvironment({ DB_CONNECTION_LIMIT: "0", DB_POOL_TIMEOUT: "soon" }, () => DatabaseUrlUtils.poolOptions("not an address"))).toMatchObject({ max: 10, connectionTimeoutMillis: 20_000 });
    });

    it("validates both variables with the rest of the environment", () => {
        expect(EnvironmentValidator.validate("publisher", { DATABASE_URL: "postgresql://u:p@db.example.org:5432/files", RABBITMQ_URL: "amqps://u:p@broker.example.org/vhost" })).toMatchObject({ DB_CONNECTION_LIMIT: 10, DB_POOL_TIMEOUT: 20 });
        expect(() => EnvironmentValidator.validate("publisher", { DATABASE_URL: "postgresql://u:p@db.example.org:5432/files", RABBITMQ_URL: "amqps://u:p@broker.example.org/vhost", DB_CONNECTION_LIMIT: "0" })).toThrow("DB_CONNECTION_LIMIT");
    });
});

describe("small utilities", () => {
    it("writes and reads cursors and refuses foreign ones", () => {
        const cursor = CursorUtils.encode({ created_at: "2026-12-11T09:00:00.000Z", uuid: "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e" });

        expect(CursorUtils.decode(cursor, FileCursorSchema)).toEqual({ created_at: "2026-12-11T09:00:00.000Z", uuid: "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e" });
        expect(() => CursorUtils.decode("bm90IGpzb24", FileCursorSchema)).toThrow();

        for (const forged of [{ created_at: "x", uuid: "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e" }, { created_at: "2026-12-11T09:00:00.000Z", uuid: "y" }, null, [], 1]) {
            expect(() => CursorUtils.decode(Buffer.from(JSON.stringify(forged)).toString("base64url"), FileCursorSchema), JSON.stringify(forged)).toThrow(expect.objectContaining({ status: 400, code: "invalid_request" }));
        }
    });

    it("guesses media types from names", () => {
        expect(MediaTypes.fromName("Lesson.MP4")).toBe("video/mp4");
        expect(MediaTypes.fromName("no-extension")).toBe("application/octet-stream");
    });

    it("signs pull zone addresses that expire", () => {
        const url = new URL(BunnyToken.sign("https://zone.example.org", "/a/b.mp4", "key", new Date(1_800_000_000_000)));

        expect(url.searchParams.get("expires")).toBe("1800000000");
        expect(url.searchParams.get("token")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });

    it("never runs more tasks at once than its limit and keeps the order of results", async () => {
        let running = 0;
        let peak = 0;
        const results = await Semaphore.map([5, 1, 4, 2, 3], 2, async (value) => {
            running++;
            peak = Math.max(peak, running);
            await new Promise((resolve) => setTimeout(resolve, value * 5));
            running--;

            return value * 10;
        });

        expect(results).toEqual([50, 10, 40, 20, 30]);
        expect(peak).toBe(2);
    });

    it("loads no extension unless named, and refuses unknown ones", () => {
        expect(ExtensionModules.load([])).toEqual([]);
        expect(() => ExtensionModules.load(["missing-extension"])).toThrow("there is no extension called missing-extension");
        expect(() => ExtensionModules.load(["../escape"])).toThrow("not a valid module name");
    });
});

describe("text the database can keep", () => {
    it("tells NUL characters and broken UTF-16 apart from any other text, keys included", () => {
        expect(StorableText.is("Lección 📚")).toBe(true);
        expect(StorableText.is("a\u0000b")).toBe(false);
        expect(StorableText.is("\ud800")).toBe(false);
        expect(StorableText.is("\udc00x")).toBe(false);
        expect(StorableText.within({ a: [{ b: "ok" }], c: 1, d: null })).toBe(true);
        expect(StorableText.within({ a: [{ b: "\u0000" }] })).toBe(false);
        expect(StorableText.within({ ["k\ud83d"]: "v" })).toBe(false);
    });

    it("writes those characters as U+FFFD in a copy, and leaves the rest as it is", () => {
        const value = { reference: "a\u0000b", ["k\ud83d"]: ["\udc00", "📚"], n: 1 };

        expect(StorableText.cleaned(value)).toEqual({ reference: "a\ufffdb", ["k\ufffd"]: ["\ufffd", "📚"], n: 1 });
        expect(value.reference).toBe("a\u0000b");

        const kept = { a: "ok" };

        expect(StorableText.cleaned(kept)).toBe(kept);
    });

    it("records in the inbox a copy of a message it can store, under the same identity", () => {
        const event = { messageId: "07e315f2-fbd6-4360-b627-c2db5f28989b", type: "file-manager.issue_read_grant", payload: { request: { reference: "x\u0000" } } };
        const recorded = StorableInbox.recordOf(event);

        expect(recorded).toMatchObject({ messageId: event.messageId, type: event.type, payload: { request: { reference: "x\ufffd" } } });
        expect(StorableInbox.recordOf({ ...event, payload: { ok: true } }).payload).toEqual({ ok: true });
    });
});
