import { Body, Controller, Delete, Get, Head, Headers, HttpCode, Param, ParseUUIDPipe, Post, Res } from "@nestjs/common";
import { GrantCreateSchema } from "../../shared/http/api.schemas";
import ByteRanges from "../../shared/http/byte-ranges";
import { CurrentIdentity, PublicRoute, RequireScope } from "../auth/auth.decorators";
import { GrantStreamWatch } from "./grant-stream-watch";
import { GrantsService } from "./grants.service";
import type { Identity } from "../../types/auth/identity.types";
import type { ReplyLike } from "../../types/http/http.types";

/**
 * Read grants: create, read and revoke them, and the anonymous address that redeems them.
 */
@Controller("v1")
export class GrantsController {
    public constructor(
        private readonly grants: GrantsService,
        private readonly watch: GrantStreamWatch,
    ) {}

    /**
     * Creates a read grant of a file.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @param body - The rendition, the duration and the uses.
     * @returns The grant with its address.
     */
    @Post("files/:uuid/grants")
    @HttpCode(201)
    @RequireScope("grants:create")
    public async create(@CurrentIdentity() identity: Identity, @Param("uuid", ParseUUIDPipe) uuid: string, @Body() body: unknown): Promise<Record<string, unknown>> {
        return await this.grants.create(identity, uuid, GrantCreateSchema.parse(body ?? {}));
    }

    /**
     * Reads a read grant: its status and its uses, never its address.
     *
     * @param identity - The caller.
     * @param uuid - The grant.
     * @returns The grant.
     */
    @Get("grants/:uuid")
    @RequireScope("grants:create")
    public async get(@CurrentIdentity() identity: Identity, @Param("uuid", ParseUUIDPipe) uuid: string): Promise<Record<string, unknown>> {
        return await this.grants.get(identity, uuid);
    }

    /**
     * Revokes a read grant.
     *
     * @param identity - The caller.
     * @param uuid - The grant.
     */
    @Delete("grants/:uuid")
    @HttpCode(204)
    @RequireScope("grants:create")
    public async revoke(@CurrentIdentity() identity: Identity, @Param("uuid", ParseUUIDPipe) uuid: string): Promise<void> {
        await this.grants.revoke(identity, uuid);
    }

    /**
     * Tells what a read grant gives, without using it: the same checks and
     * refusals as a redemption, and the type and size of the content in the
     * headers, but no use counted, no address of the provider and no content.
     * Declared before the `GET` of the same address, so that it replaces the
     * `HEAD` the server would derive from it, which would redeem the grant.
     *
     * @param token - The token.
     * @param reply - The reply.
     */
    @Head("content/:token")
    @PublicRoute()
    public async inspect(@Param("token") token: string, @Res() reply: ReplyLike): Promise<void> {
        const inspection = await this.grants.inspect(token);

        reply.header("content-type", inspection.mediaType);

        if (inspection.sizeBytes !== null) reply.header("content-length", String(inspection.sizeBytes));
        if (inspection.streamed) reply.header("accept-ranges", "bytes");

        reply.status(200).send("");
    }

    /**
     * Redeems a read grant: redirects to the provider, or streams the content
     * when the provider cannot sign an address, cut when the client leaves and
     * when the grant expires or is revoked. The token is the credential. A
     * stream serves one range of bytes when `Range` asks for one (`206`), and
     * answers `416` without counting a use when it is outside the content; a
     * `Range` it does not serve (several ranges, another unit) is ignored.
     *
     * @param token - The token.
     * @param range - The `Range` header.
     * @param reply - The reply.
     */
    @Get("content/:token")
    @PublicRoute()
    public async redeem(@Param("token") token: string, @Headers("range") range: string | undefined, @Res() reply: ReplyLike): Promise<void> {
        const redemption = await this.grants.redeem(token, ByteRanges.parse(range) ?? undefined);

        if (redemption.kind === "redirect") {
            reply.status(302).header("location", redemption.url).send("");

            return;
        }

        const { content } = redemption;

        this.watch.watch(redemption.grant.id, redemption.grant.msUntilExpiry, content.stream, reply.raw);
        reply.header("content-type", content.mediaType).header("accept-ranges", "bytes");

        if (content.sizeBytes !== null) reply.header("content-length", String(content.sizeBytes));
        if (content.range) reply.header("content-range", ByteRanges.contentRange(content.range));

        reply.status(content.range ? 206 : 200).send(content.stream);
    }
}
