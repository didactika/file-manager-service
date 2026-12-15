import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ProblemError } from "../../../shared/http/problem.error";
import { StorageProvider } from "./storage-provider";

/** The token under which every provider module is registered. */
export const STORAGE_PROVIDERS = Symbol("STORAGE_PROVIDERS");

/**
 * The provider modules this deployment has turned on with `PROVIDERS`, by name.
 *
 * A module that is shipped but not turned on is not here: a library of it
 * cannot be registered, and the existing ones answer that their provider is not
 * available.
 */
@Injectable()
export class ProviderRegistry {
    private readonly byName: ReadonlyMap<string, StorageProvider>;

    /**
     * @param config - The configuration.
     * @param providers - Every module shipped.
     */
    public constructor(config: ConfigService, @Inject(STORAGE_PROVIDERS) providers: readonly StorageProvider[]) {
        const enabled = new Set(config.getOrThrow<string[]>("PROVIDERS"));

        this.byName = new Map(providers.filter((provider) => enabled.has(provider.name)).map((provider) => [provider.name, provider]));
    }

    /**
     * Every module turned on, in name order.
     *
     * @returns The modules.
     */
    public all(): StorageProvider[] {
        return [...this.byName.values()].sort((one, other) => one.name.localeCompare(other.name));
    }

    /**
     * A module by name, when it is turned on.
     *
     * @param name - The name.
     * @returns The module, or undefined.
     */
    public find(name: string): StorageProvider | undefined {
        return this.byName.get(name);
    }

    /**
     * A module by name.
     *
     * @param name - The name.
     * @returns The module.
     * @throws ProblemError 422 when it is unknown or not turned on.
     */
    public get(name: string): StorageProvider {
        const provider = this.byName.get(name);

        if (!provider) throw ProblemError.unprocessable("provider_not_available", `The provider ${name} is not available in this deployment.`);

        return provider;
    }
}
