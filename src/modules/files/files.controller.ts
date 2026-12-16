import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res } from "@nestjs/common";
import { HalPages } from "../../shared/http/hal-pages";
import { BatchDeleteSchema, BatchGetSchema, BatchUpdateSchema, FileCreateSchema, FileListQuerySchema, FileUpdateSchema, IncludeQuerySchema } from "../../shared/http/api.schemas";
import { CurrentIdentity, RequireScope } from "../auth/auth.decorators";
import LibraryNames from "../libraries/library-names";
import { RouteLibrary } from "../libraries/library.decorators";
import { FilesService } from "./files.service";
import type { Identity } from "../../types/auth/identity.types";
import type { ReplyLike } from "../../types/files/files.types";
import type { HalPage } from "../../types/http/hal.types";
import type { RequestLike } from "../../types/http/problem.types";
import type { LibraryName } from "../../types/libraries/libraries.types";

/**
 * `/v1/libraries/{provider}/{external_id}/files` and `/v1/files`: files one by one and in batches.
 */
@Controller("v1")
export class FilesController {
    public constructor(
        private readonly files: FilesService,
        private readonly hal: HalPages,
    ) {}

    /**
     * Creates a file and hands out its upload grant.
     *
     * @param identity - The caller.
     * @param library - The library.
     * @param body - The file.
     * @returns The file and its upload grant.
     */
    @Post("libraries/:provider/:external_id/files")
    @HttpCode(201)
    @RequireScope("files:write")
    public async create(@CurrentIdentity() identity: Identity, @RouteLibrary() library: LibraryName, @Body() body: unknown): Promise<Record<string, unknown>> {
        return await this.files.create(identity, library, FileCreateSchema.parse(body));
    }

    /**
     * One page of the files of a library.
     *
     * @param identity - The caller.
     * @param library - The library.
     * @param query - Filters and page.
     * @param request - The request, for the links.
     * @returns The page in HAL.
     */
    @Get("libraries/:provider/:external_id/files")
    @RequireScope("files:read")
    public async list(@CurrentIdentity() identity: Identity, @RouteLibrary() library: LibraryName, @Query() query: unknown, @Req() request: RequestLike): Promise<HalPage<Record<string, unknown>>> {
        return this.hal.page(await this.files.list(identity, library, FileListQuerySchema.parse(query)), request.url ?? `/v1/libraries/${LibraryNames.segments(library)}/files`);
    }

    /**
     * Reads several files.
     *
     * @param identity - The caller.
     * @param body - The files.
     * @returns The files found and the ones not found.
     */
    @Post("files/batch/get")
    @HttpCode(200)
    @RequireScope("files:read")
    public async batchGet(@CurrentIdentity() identity: Identity, @Body() body: unknown): Promise<Record<string, unknown>> {
        return await this.files.batchGet(identity, BatchGetSchema.parse(body));
    }

    /**
     * Changes several files.
     *
     * @param identity - The caller.
     * @param body - The changes.
     * @param reply - The reply, to answer 202 with a task.
     * @returns The results or the task.
     */
    @Post("files/batch/update")
    @RequireScope("files:write")
    public async batchUpdate(@CurrentIdentity() identity: Identity, @Body() body: unknown, @Res({ passthrough: true }) reply: ReplyLike): Promise<Record<string, unknown>> {
        const result = await this.files.batchUpdate(identity, BatchUpdateSchema.parse(body));

        reply.status(result.status);

        return result.body;
    }

    /**
     * Deletes several files.
     *
     * @param identity - The caller.
     * @param body - The files.
     * @param reply - The reply, to answer 202 with a task.
     * @returns The results or the task.
     */
    @Post("files/batch/delete")
    @RequireScope("files:delete")
    public async batchDelete(@CurrentIdentity() identity: Identity, @Body() body: unknown, @Res({ passthrough: true }) reply: ReplyLike): Promise<Record<string, unknown>> {
        const result = await this.files.batchDelete(identity, BatchDeleteSchema.parse(body));

        reply.status(result.status);

        return result.body;
    }

    /**
     * Reads a file.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @param query - The extras.
     * @returns The file.
     */
    @Get("files/:uuid")
    @RequireScope("files:read")
    public async get(@CurrentIdentity() identity: Identity, @Param("uuid", ParseUUIDPipe) uuid: string, @Query() query: unknown): Promise<Record<string, unknown>> {
        return await this.files.get(identity, uuid, IncludeQuerySchema.parse(query).include);
    }

    /**
     * Changes a file.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @param body - The changes.
     * @returns The file.
     */
    @Patch("files/:uuid")
    @RequireScope("files:write")
    public async update(@CurrentIdentity() identity: Identity, @Param("uuid", ParseUUIDPipe) uuid: string, @Body() body: unknown): Promise<Record<string, unknown>> {
        return await this.files.update(identity, uuid, FileUpdateSchema.parse(body));
    }

    /**
     * Deletes a file, at the provider too.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     */
    @Delete("files/:uuid")
    @HttpCode(204)
    @RequireScope("files:delete")
    public async delete(@CurrentIdentity() identity: Identity, @Param("uuid", ParseUUIDPipe) uuid: string): Promise<void> {
        await this.files.delete(identity, uuid);
    }

    /**
     * Reads the state of a file again at its provider.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @returns The file.
     */
    @Post("files/:uuid/refresh")
    @HttpCode(200)
    @RequireScope("files:write")
    public async refresh(@CurrentIdentity() identity: Identity, @Param("uuid", ParseUUIDPipe) uuid: string): Promise<Record<string, unknown>> {
        return await this.files.refresh(identity, uuid);
    }
}
