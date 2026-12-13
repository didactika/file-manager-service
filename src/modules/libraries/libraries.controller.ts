import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from "@nestjs/common";
import { CredentialsWriteSchema, LibraryListQuerySchema, LibraryRegistrationSchema, LibraryUpdateSchema } from "../../types/api/api.schemas";
import { CurrentIdentity, RequireScope } from "../auth/auth.decorators";
import { LibrariesService } from "./libraries.service";
import type { Identity } from "../../types/auth/identity.types";

/**
 * `/v1/providers` and `/v1/libraries`: the provider modules and the libraries.
 */
@Controller("v1")
export class LibrariesController {
    public constructor(private readonly libraries: LibrariesService) {}

    /**
     * The provider modules of this deployment.
     *
     * @returns The modules.
     */
    @Get("providers")
    @RequireScope("files:read")
    public providers(): { items: Record<string, unknown>[] } {
        return { items: this.libraries.listProviders() };
    }

    /**
     * The libraries the caller may see, all in one answer.
     *
     * @param identity - The caller.
     * @param query - The query, which takes no parameter.
     * @returns The libraries.
     */
    @Get("libraries")
    @RequireScope("files:read")
    public async list(@CurrentIdentity() identity: Identity, @Query() query: unknown): Promise<{ items: Record<string, unknown>[]; next_cursor: null }> {
        LibraryListQuerySchema.parse(query);

        return { items: await this.libraries.list(identity), next_cursor: null };
    }

    /**
     * Registers a library.
     *
     * @param identity - The caller.
     * @param body - The library.
     * @returns The library.
     */
    @Post("libraries")
    @HttpCode(201)
    @RequireScope("libraries:admin")
    public async register(@CurrentIdentity() identity: Identity, @Body() body: unknown): Promise<Record<string, unknown>> {
        return await this.libraries.register(identity, LibraryRegistrationSchema.parse(body));
    }

    /**
     * Reads a library.
     *
     * @param identity - The caller.
     * @param library - `<provider>:<external_id>`.
     * @returns The library.
     */
    @Get("libraries/:library")
    @RequireScope("files:read")
    public async get(@CurrentIdentity() identity: Identity, @Param("library") library: string): Promise<Record<string, unknown>> {
        return await this.libraries.get(identity, library);
    }

    /**
     * Changes a library.
     *
     * @param identity - The caller.
     * @param library - `<provider>:<external_id>`.
     * @param body - The changes.
     * @returns The library.
     */
    @Patch("libraries/:library")
    @RequireScope("libraries:admin")
    public async update(@CurrentIdentity() identity: Identity, @Param("library") library: string, @Body() body: unknown): Promise<Record<string, unknown>> {
        return await this.libraries.update(identity, library, LibraryUpdateSchema.parse(body));
    }

    /**
     * Removes a library from the service; its content stays at the provider.
     *
     * @param identity - The caller.
     * @param library - `<provider>:<external_id>`.
     */
    @Delete("libraries/:library")
    @HttpCode(204)
    @RequireScope("libraries:admin")
    public async remove(@CurrentIdentity() identity: Identity, @Param("library") library: string): Promise<void> {
        await this.libraries.remove(identity, library);
    }

    /**
     * Sets or rotates the credentials of a library.
     *
     * @param identity - The caller.
     * @param library - `<provider>:<external_id>`.
     * @param body - The credentials.
     * @returns What can be known about them.
     */
    @Put("libraries/:library/credentials")
    @RequireScope("libraries:admin")
    public async credentials(@CurrentIdentity() identity: Identity, @Param("library") library: string, @Body() body: unknown): Promise<Record<string, unknown>> {
        return await this.libraries.setCredentials(identity, library, CredentialsWriteSchema.parse(body));
    }

    /**
     * Asks for a synchronisation of a library with its provider.
     *
     * @param identity - The caller.
     * @param library - `<provider>:<external_id>`.
     * @returns The task.
     */
    @Post("libraries/:library/sync")
    @HttpCode(202)
    @RequireScope("libraries:admin")
    public async sync(@CurrentIdentity() identity: Identity, @Param("library") library: string): Promise<Record<string, unknown>> {
        return await this.libraries.synchronise(identity, library);
    }
}
