import { Controller, Get, Param, Query, Req } from "@nestjs/common";
import { HalPages } from "../../shared/http/hal-pages";
import { ProviderListQuerySchema } from "../../shared/http/api.schemas";
import { RequireScope } from "../auth/auth.decorators";
import { ProviderCatalogue } from "./core/provider-catalogue";
import type { HalPage } from "../../types/http/hal.types";
import type { RequestLike } from "../../types/http/problem.types";
import type { ProviderDescription } from "../../types/providers/provider.types";

/**
 * `/v1/providers`: the provider modules of this deployment, described so that
 * a client can register a library of any of them without knowing it beforehand.
 */
@Controller("v1/providers")
export class ProvidersController {
    public constructor(
        private readonly catalogue: ProviderCatalogue,
        private readonly hal: HalPages,
    ) {}

    /**
     * One page of the provider modules turned on.
     *
     * @param query - The page.
     * @param request - The request, for the links.
     * @returns The page in HAL.
     */
    @Get()
    @RequireScope("files:read")
    public list(@Query() query: unknown, @Req() request: RequestLike): HalPage<ProviderDescription> {
        const { page, limit } = ProviderListQuerySchema.parse(query);

        return this.hal.page(HalPages.slice(this.catalogue.all(), page, limit), request.url ?? "/v1/providers");
    }

    /**
     * One provider module.
     *
     * @param provider - Its name.
     * @returns Its description.
     */
    @Get(":provider")
    @RequireScope("files:read")
    public get(@Param("provider") provider: string): ProviderDescription {
        return this.catalogue.one(provider);
    }
}
