import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from "@nestjs/common";
import { FolderCreateSchema, FolderDeleteQuerySchema, FolderListQuerySchema } from "../../types/api/api.schemas";
import { CurrentIdentity, RequireScope } from "../auth/auth.decorators";
import { FoldersService } from "./folders.service";
import type { Identity } from "../../types/auth/identity.types";

/**
 * `/v1/libraries/{library}/folders`: the folders of a library.
 */
@Controller("v1/libraries/:library/folders")
export class FoldersController {
    public constructor(private readonly folders: FoldersService) {}

    /**
     * The folders of a library, all in one answer.
     *
     * @param identity - The caller.
     * @param library - `<provider>:<external_id>`.
     * @param query - `parent`, to keep only the folders directly inside it.
     * @returns The folders.
     */
    @Get()
    @RequireScope("files:read")
    public async list(@CurrentIdentity() identity: Identity, @Param("library") library: string, @Query() query: unknown): Promise<{ items: { path: string; files: number }[]; next_cursor: null }> {
        return { items: await this.folders.list(identity, library, FolderListQuerySchema.parse(query).parent), next_cursor: null };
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
