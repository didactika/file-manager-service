import { z } from "zod";
import { ProblemError } from "../../../shared/http/problem.error";
import type { LibraryPlace } from "../../../types/providers/provider.types";
import type { StorageProvider } from "./storage-provider";

/**
 * What identifies a library at its provider, as a request writes it: a name,
 * or a number some providers use. It is a segment of the address of the
 * library, so it has no slashes and is not a relative step.
 */
const Identifier = z.union([z.string(), z.number().int().nonnegative().transform(String)])
    .pipe(z.string().min(1).max(255).regex(/^[^\s/\\]+$/, "has no spaces or slashes").refine((value) => value !== "." && value !== "..", "is not . or .."));

/**
 * The block of a provider: what is the provider's own in a library or in a
 * file, under the name of the provider and in the provider's words. The core
 * of the service only carries it; each module says what goes in it.
 */
export default class ProviderBlock {
    /**
     * Reads the block of a provider from a body. Any other field the body is
     * not known to have is refused, the block of another provider among them.
     *
     * @param provider - The module.
     * @param body - The body of the request.
     * @param known - The fields every provider shares.
     * @returns The block, or undefined when the body does not carry it.
     * @throws ProblemError 400 when the body has other fields or the block is not an object.
     */
    public static read(provider: StorageProvider, body: Readonly<Record<string, unknown>>, known: readonly string[]): Record<string, unknown> | undefined {
        const block = provider.terms.block;
        const unknown = Object.keys(body).filter((field) => field !== block && !known.includes(field));

        if (unknown.length > 0) throw ProblemError.invalid(`unknown fields: ${unknown.join(", ")}. What is of the provider goes in ${block}.`);

        const value = body[block];

        if (value === undefined) return undefined;
        if (typeof value !== "object" || value === null || Array.isArray(value)) throw ProblemError.invalid(`${block} must be an object.`);

        return value as Record<string, unknown>;
    }

    /**
     * Splits a block into where the library is at the provider and its settings.
     *
     * @param provider - The module.
     * @param block - The block.
     * @returns The identifier, when the block names it, and the rest.
     * @throws ProblemError 400 when the identifier is not one.
     */
    public static place(provider: StorageProvider, block: Readonly<Record<string, unknown>>): LibraryPlace {
        const { [provider.terms.library]: identifier, ...settings } = block;

        if (identifier === undefined) return { externalId: undefined, settings };

        const parsed = Identifier.safeParse(identifier);

        if (!parsed.success) throw ProblemError.invalid(`${provider.terms.block}.${provider.terms.library}: ${parsed.error.issues[0]?.message ?? "invalid"}`);

        return { externalId: parsed.data, settings };
    }

    /**
     * Checks the settings of a library against its module. A setting that
     * looks like a credential is refused: credentials go through their own route.
     *
     * @param provider - The module.
     * @param settings - The settings.
     * @returns The settings with their defaults.
     * @throws ProblemError 400 when a setting is unknown or not valid.
     */
    public static settings(provider: StorageProvider, settings: Readonly<Record<string, unknown>>): Record<string, unknown> {
        const parsed = provider.settingsSchema.safeParse(settings);

        if (!parsed.success) {
            const issue = parsed.error.issues[0];

            throw ProblemError.invalid(`${[provider.terms.block, ...(issue?.path ?? [])].join(".")}: ${issue?.message ?? "invalid"}`);
        }

        return parsed.data;
    }

    /**
     * The block of a library: its identifier at the provider and its settings.
     *
     * @param provider - The module.
     * @param library - The identifier and the settings kept.
     * @returns The block.
     */
    public static ofLibrary(provider: StorageProvider, library: { externalId: string; settings: unknown }): Record<string, unknown> {
        return { [provider.terms.library]: library.externalId, ...(library.settings as Record<string, unknown>) };
    }

    /**
     * The block of a file: its identifier at the provider and what the module
     * wants to show of it.
     *
     * @param provider - The module.
     * @param file - The identifier and the data kept.
     * @returns The block.
     */
    public static ofFile(provider: StorageProvider, file: { providerRef: string; providerData: unknown }): Record<string, unknown> {
        return { [provider.terms.file]: file.providerRef, ...(file.providerData as Record<string, unknown>) };
    }

    /**
     * The JSON Schema of the block of a library, built from the settings of the
     * module: what a client may write when it registers one.
     *
     * @param provider - The module.
     * @returns The schema.
     */
    public static librarySchema(provider: StorageProvider): Record<string, unknown> {
        const settings = z.toJSONSchema(provider.settingsSchema, { io: "input", unrepresentable: "any" }) as { properties?: Record<string, unknown>; required?: string[] };

        return {
            type: "object",
            properties: { [provider.terms.library]: { type: "string", minLength: 1, maxLength: 255, pattern: "^[^\\s/\\\\]+$" }, ...(settings.properties ?? {}) },
            required: [provider.terms.library, ...(settings.required ?? [])],
            additionalProperties: false,
        };
    }
}
