import { Injectable } from "@nestjs/common";
import { z } from "zod";
import { SecretStore } from "../../../secrets/secret-store.service";
import type { BunnyAccountSettingsValues } from "../../../../types/providers/bunny-account.types";

/**
 * Reads an empty variable as one that is not set.
 *
 * @param value - The value of the variable.
 * @returns The value, or undefined when it is empty.
 */
const unsetWhenBlank = (value: unknown): unknown => (typeof value === "string" && value.trim() === "" ? undefined : value);

const SCHEMA = z.object({
    BUNNY_ACCOUNT_KEY: z.preprocess(unsetWhenBlank, z.string().trim().max(16_384).optional()),
    BUNNY_ACCOUNT_API_URL: z.preprocess(unsetWhenBlank, z.url({ protocol: /^https?$/ }).default("https://api.bunny.net")).transform((value) => value.replace(/\/+$/, "")),
});

/**
 * The settings of the Bunny account, which only the Bunny account routes read.
 * `BUNNY_ACCOUNT_KEY` is the account API key, a value or `secret:<name>` of
 * the secret directory as a library credential; without it the account routes
 * answer `422 bunny_account_not_configured` and everything else works as
 * before, each library with its own key.
 */
@Injectable()
export class BunnyAccountSettings {
    private values: Promise<BunnyAccountSettingsValues> | null = null;

    public constructor(private readonly secrets: SecretStore) {
        BunnyAccountSettings.parse();
    }

    /**
     * The settings.
     *
     * @returns The settings, with the key resolved.
     */
    public async get(): Promise<BunnyAccountSettingsValues> {
        this.values ??= this.load().catch((error: unknown) => {
            this.values = null;

            throw error;
        });

        return await this.values;
    }

    /**
     * Reads the settings and resolves the key.
     *
     * @returns The settings.
     */
    private async load(): Promise<BunnyAccountSettingsValues> {
        const parsed = BunnyAccountSettings.parse();
        const reference = parsed.BUNNY_ACCOUNT_KEY ? SecretStore.referenceOf(parsed.BUNNY_ACCOUNT_KEY) : null;

        return {
            accessKey: reference ? await this.secrets.resolve(reference) : (parsed.BUNNY_ACCOUNT_KEY ?? null),
            apiUrl: parsed.BUNNY_ACCOUNT_API_URL,
        };
    }

    /**
     * Validates the variables, so that a wrong value stops the API at start.
     *
     * @returns The variables.
     * @throws Error naming every variable that is wrong.
     */
    private static parse(): z.infer<typeof SCHEMA> {
        const result = SCHEMA.safeParse(process.env);

        if (!result.success) throw new Error(`Invalid Bunny account settings: ${result.error.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`).join("; ")}`);

        return result.data;
    }
}
