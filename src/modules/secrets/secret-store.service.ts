import { Injectable, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ProblemError } from "../../shared/http/problem.error";

const NONCE_BYTES = 12;

const TAG_BYTES = 16;

const REFERENCE = /^secret:([A-Za-z0-9][A-Za-z0-9._-]{0,127})$/;

/**
 * Keeps the credentials of the providers.
 *
 * A value is encrypted with AES-256-GCM under the master key, which is read from
 * a file and never stored in the database; a stolen database gives no
 * credential. A credential can instead be a reference, `secret:<name>`, to a file
 * of `SECRETS_DIR` mounted by the platform, read only when it is used.
 */
@Injectable()
export class SecretStore implements OnModuleInit {
    private key: Buffer | null = null;

    public constructor(private readonly config: ConfigService) {}

    /** Reads the master key at start-up and fails if it is not 32 bytes. */
    public async onModuleInit(): Promise<void> {
        const file = this.config.getOrThrow<string>("SECRET_MASTER_KEY_FILE");
        const key = Buffer.from((await readFile(file, "utf8")).trim(), "base64");

        if (key.length !== 32) throw new Error("SECRET_MASTER_KEY_FILE must hold 32 random bytes in base64");

        this.key = key;
    }

    /**
     * Whether a credential is a reference to the secret directory.
     *
     * @param value - The credential as given.
     * @returns The name of the secret, or null when it is a value.
     */
    public static referenceOf(value: string): string | null {
        return REFERENCE.exec(value)?.[1] ?? null;
    }

    /**
     * Encrypts a value.
     *
     * @param value - The value.
     * @returns Nonce, ciphertext and tag.
     */
    public encrypt(value: string): Buffer {
        const nonce = randomBytes(NONCE_BYTES);
        const cipher = createCipheriv("aes-256-gcm", this.masterKey(), nonce);
        const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);

        return Buffer.concat([nonce, ciphertext, cipher.getAuthTag()]);
    }

    /**
     * Decrypts a value.
     *
     * @param sealed - Nonce, ciphertext and tag.
     * @returns The value.
     * @throws Error when it was not encrypted with this master key or was changed.
     */
    public decrypt(sealed: Uint8Array): string {
        const bytes = Buffer.from(sealed);
        const nonce = bytes.subarray(0, NONCE_BYTES);
        const tag = bytes.subarray(bytes.length - TAG_BYTES);
        const decipher = createDecipheriv("aes-256-gcm", this.masterKey(), nonce);

        decipher.setAuthTag(tag);

        return Buffer.concat([decipher.update(bytes.subarray(NONCE_BYTES, bytes.length - TAG_BYTES)), decipher.final()]).toString("utf8");
    }

    /**
     * Reads a secret of the secret directory.
     *
     * @param name - The name of the secret.
     * @returns Its value, without the trailing line break.
     * @throws ProblemError when there is no secret directory or no such secret.
     */
    public async resolve(name: string): Promise<string> {
        const directory = this.config.get<string>("SECRETS_DIR");

        if (!directory) throw ProblemError.unprocessable("secret_store_not_configured", "Credentials by reference need SECRETS_DIR.");

        const value = await readFile(path.join(directory, name), "utf8").catch(() => null);

        if (value === null) throw ProblemError.unprocessable("secret_not_found", `The secret ${name} does not exist.`);

        return value.replace(/\r?\n$/, "");
    }

    /**
     * The master key, once it has been read.
     *
     * @returns The key.
     */
    private masterKey(): Buffer {
        if (!this.key) throw new Error("The master key has not been read yet");

        return this.key;
    }
}
