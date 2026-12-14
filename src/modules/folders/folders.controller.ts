import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Req } from "@nestjs/common";
import { HalPages } from "../../shared/http/hal-pages";
import { FolderCreateSchema, FolderDeleteQuerySchema, FolderListQuerySchema } from "../../types/api/api.schemas";
import { CurrentIdentity, RequireScope } from "../auth/auth.decorators";
import { FoldersService } from "./folders.service";
import type { Identity } from "../../types/auth/identity.types";
import type { HalPage } from "../../types/http/hal.types";
import type { RequestLike } from "../../types/http/problem.types";

/**
 * `/v1/libraries/{library}/folders`: the folders of a library.
 */
@Controller("v1/libraries/:library/folders")
export class FoldersController {
    public constructor(
        private readonly folders: FoldersService,
        private readonly hal: HalPages,
    ) {}

    /**
     * One page of the folders of a library.
     *
     * @param identity - The caller.
     * @param library - `<provider>:<external_id>`.
     * @param query - `parent`, to keep only the folders directly inside it, and the page.
     * @param request - The request, for the links.
     * @returns The page in HAL.
     */
    @Get()
    @RequireScope("files:read")
    public async list(@CurrentIdentity() identity: Identity, @Param("library") library: string, @Query() query: unknown, @Req() request: RequestLike): Promise<HalPage<{ path: string; files: number }>> {
        const { parent, page, limit } = FolderListQuerySchema.parse(query);

        return this.hal.page(HalPages.slice(await this.folders.list(identity, library, parent), page, limit), request.url ?? `/v1/libraries/${library}/folders`);
    }

    /**
     * Creates a folder.
     *
     * @param identity - The caller.
     * @param library - `<provider>:<external_id>`.
     * @param body - The folder.
     * @returns The folder.
     */
    @Post()
    @HttpCode(201)
    @RequireScope("files:write")
    public async create(@CurrentIdentity() identity: Identity, @Param("library") library: string, @Body() body: unknown): Promise<{ path: string; files: number }> {
        return await this.folders.create(identity, library, FolderCreateSchema.parse(body).path);
    }

    /**
     * Deletes an empty folder.
     *
     * @param identity - The caller.
     * @param library - `<provider>:<external_id>`.
     * @param query - The folder.
     */
    @Delete()
    @HttpCode(204)
    @RequireScope("files:delete")
    public async delete(@CurrentIdentity() identity: Identity, @Param("library") library: string, @Query() query: unknown): Promise<void> {
        await this.folders.delete(identity, library, FolderDeleteQuerySchema.parse(query).path);
    }
}
