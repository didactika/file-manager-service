import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Res } from "@nestjs/common";
import { GrantCreateSchema } from "../../types/api/api.schemas";
import { CurrentIdentity, PublicRoute, RequireScope } from "../auth/auth.decorators";
import { GrantsService } from "./grants.service";
import type { Identity } from "../../types/auth/identity.types";

interface ReplyLike {
    status(code: number): ReplyLike;
    header(name: string, value: string): ReplyLike;
    send(body: unknown): void;
}

/**
 * Read grants: create and revoke them, and the anonymous address that redeems them.
 */
@Controller("v1")
export class GrantsController {
    public constructor(private readonly grants: GrantsService) {}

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
     * Redeems a read grant: redirects to the provider, or streams the content
     * when the provider cannot sign an address. The token is the credential.
     *
     * @param token - The token.
     * @param reply - The reply.
     */
    @Get("content/:token")
    @PublicRoute()
    public async redeem(@Param("token") token: string, @Res() reply: ReplyLike): Promise<void> {
        const redemption = await this.grants.redeem(token);

        if (redemption.kind === "redirect") {
            reply.status(302).header("location", redemption.url).send("");

            return;
        }

        const { content } = redemption;

        reply.header("content-type", content.mediaType);

        if (content.sizeBytes !== null) reply.header("content-length", String(content.sizeBytes));

        reply.status(200).send(content.stream);
    }
}
