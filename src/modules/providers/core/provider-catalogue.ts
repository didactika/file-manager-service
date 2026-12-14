import { Injectable } from "@nestjs/common";
import { ProblemError } from "../../../shared/http/problem.error";
import ProviderBlock from "./provider-block";
import { ProviderRegistry } from "./provider-registry";
import type { ProviderDescription } from "../../../types/providers/provider.types";
import type { StorageProvider } from "./storage-provider";

/**
 * What this deployment says of its provider modules: what each can do, the
 * words it uses and what a library of it is registered with. A client reads it
 * to build a registration without knowing any provider beforehand.
 */
@Injectable()
export class ProviderCatalogue {
    public constructor(private readonly providers: ProviderRegistry) {}

    /**
     * Every module turned on.
     *
     * @returns Their descriptions, in name order.
     */
    public all(): ProviderDescription[] {
        return this.providers.all().map((provider) => ProviderCatalogue.describe(provider));
    }

    /**
     * One module.
     *
     * @param name - Its name.
     * @returns Its description.
     * @throws ProblemError 404 when it is unknown or not turned on.
     */
    public one(name: string): ProviderDescription {
        const provider = this.providers.find(name);

        if (!provider) throw ProblemError.notFound("Provider");

        return ProviderCatalogue.describe(provider);
    }

    /**
     * Describes a module.
     *
     * @param provider - The module.
     * @returns Its description.
     */
    private static describe(provider: StorageProvider): ProviderDescription {
        return {
            provider: provider.name,
            title: provider.title,
            block: provider.terms.block,
            capabilities: [...provider.capabilities],
            library: { identifier: provider.terms.library, schema: ProviderBlock.librarySchema(provider) },
            file: { identifier: provider.terms.file },
            credentials: [
                ...provider.credentialNames.map((name) => ({ name, required: true })),
                ...provider.optionalCredentialNames.map((name) => ({ name, required: false })),
            ],
        };
    }
}
