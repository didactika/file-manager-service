import { Body, Controller, Delete, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, Res } from "@nestjs/common";
import { HalPages } from "../../shared/http/hal-pages";
import { AttachmentBatchSchema, AttachmentListQuerySchema, AttachmentName, AttachmentWriteSchema } from "../../shared/http/api.schemas";
import { CurrentIdentity, RequireScope } from "../auth/auth.decorators";
import FileMapper from "../files/file.mapper";
import { AttachmentsService } from "./attachments.service";
import type { Identity } from "../../types/auth/identity.types";
import type { HalPage } from "../../types/http/hal.types";
import type { ReplyLike } from "../../types/http/http.types";
import type { RequestLike } from "../../types/http/problem.types";

/**
 * `/v1/files/{uuid}/attachments`: the attachments of a file.
 */
@Controller("v1/files/:uuid/attachments")
export class AttachmentsController {
    public constructor(
        private readonly attachments: AttachmentsService,
        private readonly hal: HalPages,
    ) {}

    /**
     * One page of the attachments of a file.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @param query - `kind`, to keep only the attachments of that kind, and the page.
     * @param request - The request, for the links.
     * @returns The page of their sheets in HAL.
     */
    @Get()
    @RequireScope("files:read")
    public async list(@CurrentIdentity() identity: Identity, @Param("uuid", ParseUUIDPipe) uuid: string, @Query() query: unknown, @Req() request: RequestLike): Promise<HalPage<Record<string, unknown>>> {
        const { kind, page, limit } = AttachmentListQuerySchema.parse(query);

        return this.hal.page(HalPages.slice(await this.attachments.list(identity, uuid, kind), page, limit), request.url ?? `/v1/files/${uuid}/attachments`);
    }

    /**
     * Stores several attachments of a file at once; an item whose condition
     * fails is reported and the others are stored.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @param body - The attachments.
     * @returns The outcome of each item.
     */
    @Post("batch")
    @HttpCode(200)
    @RequireScope("attachments:write")
    public async batch(@CurrentIdentity() identity: Identity, @Param("uuid", ParseUUIDPipe) uuid: string, @Body() body: unknown): Promise<{ results: Record<string, unknown>[] }> {
        return { results: await this.attachments.batch(identity, uuid, AttachmentBatchSchema.parse(body)) };
    }

    /**
     * Reads an attachment: its sheet with `Accept: application/json`, its content
     * otherwise. The `ETag` is the fingerprint of the content.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @param kind - The kind of the attachment.
     * @param key - Its key.
     * @param accept - The `Accept` header.
     * @param reply - The reply.
     */
    @Get(":kind/:key")
    @RequireScope("files:read")
    public async get(
        @CurrentIdentity() identity: Identity,
        @Param("uuid", ParseUUIDPipe) uuid: string,
        @Param("kind") kind: string,
        @Param("key") key: string,
        @Headers("accept") accept: string | undefined,
        @Res() reply: ReplyLike,
    ): Promise<void> {
        AttachmentName.parse(kind);
        AttachmentName.parse(key);

        if (!accept || accept.includes("application/json")) {
            const row = await this.attachments.get(identity, uuid, kind, key);

            if (row.sha256) reply.header("etag", `"${row.sha256}"`);

            reply.status(200).header("content-type", "application/json").send(FileMapper.attachmentToApi(row));

            return;
        }

        const { row, content } = await this.attachments.content(identity, uuid, kind, key);

        if (row.sha256) reply.header("etag", `"${row.sha256}"`);

        reply.status(200).header("content-type", row.mediaType).send(content);
    }

    /**
     * Stores or replaces an attachment, with `If-Match` or `If-None-Match: *` as
     * conditions.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @param kind - The kind of the attachment.
     * @param key - Its key.
     * @param body - The attachment.
     * @param ifMatch - The `If-Match` header.
     * @param ifNoneMatch - The `If-None-Match` header.
     * @param reply - The reply.
     */
    @Put(":kind/:key")
    @RequireScope("attachments:write")
    public async put(
        @CurrentIdentity() identity: Identity,
        @Param("uuid", ParseUUIDPipe) uuid: string,
        @Param("kind") kind: string,
        @Param("key") key: string,
        @Body() body: unknown,
        @Headers("if-match") ifMatch: string | undefined,
        @Headers("if-none-match") ifNoneMatch: string | undefined,
        @Res() reply: ReplyLike,
    ): Promise<void> {
        const result = await this.attachments.put(identity, uuid, AttachmentName.max(40).parse(kind), AttachmentName.parse(key), AttachmentWriteSchema.parse(body), { ifMatch, ifNoneMatch });

        if (result.attachment.sha256) reply.header("etag", `"${result.attachment.sha256}"`);

        reply.status(result.created ? 201 : 200).header("content-type", "application/json").send(FileMapper.attachmentToApi(result.attachment));
    }

    /**
     * Deletes an attachment, with `If-Match` as a condition.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @param kind - The kind of the attachment.
     * @param key - Its key.
     * @param ifMatch - The `If-Match` header.
     */
    @Delete(":kind/:key")
    @HttpCode(204)
    @RequireScope("attachments:write")
    public async delete(
        @CurrentIdentity() identity: Identity,
        @Param("uuid", ParseUUIDPipe) uuid: string,
        @Param("kind") kind: string,
        @Param("key") key: string,
        @Headers("if-match") ifMatch: string | undefined,
    ): Promise<void> {
        await this.attachments.delete(identity, uuid, kind, key, ifMatch);
    }
}
