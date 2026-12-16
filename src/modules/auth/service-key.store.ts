import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { verify } from "@node-rs/argon2";
import { readFile, stat } from "node:fs/promises";
import { z } from "zod";
import HashUtils from "../../shared/utils/hash.utils";
import ServiceKeyFormat from "./service-key.format";
import type { Identity, ServiceKeyEntry } from "../../types/auth/identity.types";

const KeysFileSchema = z.object({
    keys: z.array(z.object({
        id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/),
        hash: z.string().startsWith("$argon2id$"),
        scopes: z.array(z.string()).min(1),
        libraries: z.union([z.literal("*"), z.array(z.string())]),
        expires_at: z.iso.datetime({ offset: true }).nullable().optional(),
        disabled: z.boolean().optional(),
    }).strict()),
}).strict();

const CACHE_SECONDS = 60;

const CACHE_LIMIT = 10_000;

/**
 * The service keys, read from `AUTH_KEYS_FILE` and read again when the file
 * changes, so that a key is added, rotated or revoked without restarting.
 *
 * Checking an Argon2id fingerprint costs tens of milliseconds on purpose. A key
 * that passed is remembered for a minute, and never past its `expires_at`, by the SHA-256 of the whole key, so a
 * busy client does not pay that on every call; a revoked key stops working at
 * most a minute later.
 */
@Injectable()
export class ServiceKeyStore {
    private readonly logger = new Logger(ServiceKeyStore.name);

    private entries = new Map<string, ServiceKeyEntry>();

    private readonly passed = new Map<string, { identity: Identity; until: number }>();

    private loadedMtime = -1;

    private checkedAt = 0;

    public constructor(private readonly config: ConfigService) {}

    /**
     * Whether service keys are configured at all.
     *
     * @returns Whether they are.
     */
    public enabled(): boolean {
        return Boolean(this.config.get<string>("AUTH_KEYS_FILE"));
    }

    /**
     * Checks a service key.
     *
     * @param value - The key the client sent.
     * @returns The identity, or null when the key is not valid.
     */
    public async identify(value: string): Promise<Identity | null> {
        const parsed = ServiceKeyFormat.read(value);

        if (!parsed || !this.enabled()) return null;

        await this.reloadIfChanged();

        const fingerprint = HashUtils.sha256(value);
        const remembered = this.passed.get(fingerprint);

        if (remembered && remembered.until > Date.now() && this.entries.get(parsed.id)?.hash !== undefined) return remembered.identity;

        const entry = this.entries.get(parsed.id);

        if (!entry || entry.disabled || (entry.expires_at && Date.parse(entry.expires_at) <= Date.now())) return null;
        if (!(await verify(entry.hash, parsed.secret).catch(() => false))) return null;

        const identity: Identity = {
            subject: `key:${entry.id}`,
            method: "key",
            scopes: new Set(entry.scopes),
            libraries: entry.libraries === "*" ? "*" : new Set(entry.libraries),
        };

        if (this.passed.size >= CACHE_LIMIT) this.passed.clear();

        this.passed.set(fingerprint, { identity, until: Math.min(Date.now() + CACHE_SECONDS * 1000, entry.expires_at ? Date.parse(entry.expires_at) : Infinity) });

        return identity;
    }

    /**
     * The entry of a key as the keys file says it now, for work asked for with
     * the key and done later, which is checked again when it runs.
     *
     * @param id - The id of the key.
     * @returns The entry; null when the key is no longer in the file, is disabled or has expired; undefined when the file could never be read, so nothing can be said.
     */
    public async entryOf(id: string): Promise<ServiceKeyEntry | null | undefined> {
        await this.reloadIfChanged();

        if (this.loadedMtime < 0) return undefined;

        const entry = this.entries.get(id);

        if (!entry || entry.disabled || (entry.expires_at && Date.parse(entry.expires_at) <= Date.now())) return null;

        return entry;
    }

    /**
     * Reads the keys file again when it changed, at most once per
     * `AUTH_KEYS_RELOAD_SECONDS`. A file that does not parse leaves the keys as
     * they were and says so in the log.
     */
    private async reloadIfChanged(): Promise<void> {
        const every = this.config.getOrThrow<number>("AUTH_KEYS_RELOAD_SECONDS") * 1000;

        if (this.loadedMtime >= 0 && Date.now() - this.checkedAt < every) return;

        this.checkedAt = Date.now();

        const file = this.config.getOrThrow<string>("AUTH_KEYS_FILE");
        const info = await stat(file).catch(() => null);

        if (!info || info.mtimeMs === this.loadedMtime) return;

        try {
            const parsed = KeysFileSchema.parse(JSON.parse(await readFile(file, "utf8")));

            this.entries = new Map(parsed.keys.map((entry) => [entry.id, entry]));
            this.passed.clear();
            this.loadedMtime = info.mtimeMs;
            this.logger.log(`Loaded ${this.entries.size} service keys`);
        } catch (error) {
            this.logger.error(`The keys file could not be read; the previous keys stay: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
}
