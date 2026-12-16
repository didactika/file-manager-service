import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, Req } from "@nestjs/common";
import { HalPages } from "../../shared/http/hal-pages";
import { CredentialsWriteSchema, LibraryListQuerySchema, LibraryRegistrationSchema, LibraryUpdateSchema } from "../../shared/http/api.schemas";
import { CurrentIdentity, RequireScope } from "../auth/auth.decorators";
import { LibrariesService } from "./libraries.service";
import { RouteLibrary } from "./library.decorators";
import type { Identity } from "../../types/auth/identity.types";
import type { HalPage } from "../../types/http/hal.types";
import type { RequestLike } from "../../types/http/problem.types";
import type { LibraryName } from "../../types/libraries/libraries.types";

/**
 * `/v1/libraries`: the libraries, each named by its provider and by what
 * identifies it there, `/v1/libraries/{provider}/{external_id}`.
 */
@Controller("v1")
export class LibrariesController {
    public constructor(
        private readonly libraries: LibrariesService,
        private readonly hal: HalPages,
    ) {}

    /**
     * One page of the libraries the caller may see, of every provider.
     *
     * @param identity - The caller.
     * @param query - The page.
     * @param request - The request, for the links.
     * @returns The page in HAL.
     */
    @Get("libraries")
    @RequireScope("files:read")
    public async list(@CurrentIdentity() identity: Identity, @Query() query: unknown, @Req() request: RequestLike): Promise<HalPage<Record<string, unknown>>> {
        const { page, limit } = LibraryListQuerySchema.parse(query);

        return this.hal.page(HalPages.slice(await this.libraries.list(identity), page, limit), request.url ?? "/v1/libraries");
    }

    /**
     * One page of the libraries of a provider the caller may see.
     *
     * @param identity - The caller.
     * @param provider - The provider.
     * @param query - The page.
     * @param request - The request, for the links.
     * @returns The page in HAL.
     */
    @Get("libraries/:provider")
    @RequireScope("files:read")
    public async listOfProvider(@CurrentIdentity() identity: Identity, @Param("provider") provider: string, @Query() query: unknown, @Req() request: RequestLike): Promise<HalPage<Record<string, unknown>>> {
        const { page, limit } = LibraryListQuerySchema.parse(query);

        return this.hal.page(HalPages.slice(await this.libraries.list(identity, provider), page, limit), request.url ?? `/v1/libraries/${encodeURIComponent(provider)}`);
    }

    /**
     * Registers a library of a provider.
     *
     * @param identity - The caller.
     * @param provider - The provider.
     * @param body - The library.
     * @returns The library.
     */
    @Post("libraries/:provider")
    @HttpCode(201)
    @RequireScope("libraries:admin")
    public async register(@CurrentIdentity() identity: Identity, @Param("provider") provider: string, @Body() body: unknown): Promise<Record<string, unknown>> {
        return await this.libraries.register(identity, provider, LibraryRegistrationSchema.parse(body));
    }

    /**
     * Reads a library.
     *
     * @param identity - The caller.
     * @param library - The library.
     * @returns The library.
     */
    @Get("libraries/:provider/:external_id")
    @RequireScope("files:read")
    public async get(@CurrentIdentity() identity: Identity, @RouteLibrary() library: LibraryName): Promise<Record<string, unknown>> {
        return await this.libraries.get(identity, library);
    }

    /**
     * Changes a library.
     *
     * @param identity - The caller.
     * @param library - The library.
     * @param body - The changes.
     * @returns The library.
     */
    @Patch("libraries/:provider/:external_id")
    @RequireScope("libraries:admin")
    public async update(@CurrentIdentity() identity: Identity, @RouteLibrary() library: LibraryName, @Body() body: unknown): Promise<Record<string, unknown>> {
        return await this.libraries.update(identity, library, LibraryUpdateSchema.parse(body));
    }

    /**
     * Removes a library from the service; its content stays at the provider.
     *
     * @param identity - The caller.
     * @param library - The library.
     */
    @Delete("libraries/:provider/:external_id")
    @HttpCode(204)
    @RequireScope("libraries:admin")
    public async remove(@CurrentIdentity() identity: Identity, @RouteLibrary() library: LibraryName): Promise<void> {
        await this.libraries.remove(identity, library);
    }

    /**
     * Sets or rotates the credentials of a library.
     *
     * @param identity - The caller.
     * @param library - The library.
     * @param body - The credentials.
     * @returns What can be known about them.
     */
    @Put("libraries/:provider/:external_id/credentials")
    @RequireScope("libraries:admin")
    public async credentials(@CurrentIdentity() identity: Identity, @RouteLibrary() library: LibraryName, @Body() body: unknown): Promise<Record<string, unknown>> {
        return await this.libraries.setCredentials(identity, library, CredentialsWriteSchema.parse(body));
    }

    /**
     * Asks for a synchronisation of a library with its provider.
     *
     * @param identity - The caller.
     * @param library - The library.
     * @returns The task.
     */
    @Post("libraries/:provider/:external_id/sync")
    @HttpCode(202)
    @RequireScope("libraries:admin")
    public async sync(@CurrentIdentity() identity: Identity, @RouteLibrary() library: LibraryName): Promise<Record<string, unknown>> {
        return await this.libraries.synchronise(identity, library);
    }
}
