import { Controller, HttpCode, Post, Req } from "@nestjs/common";
import { StreamBody } from "../../shared/http/stream-body.decorator";
import { PublicRoute } from "../auth/auth.decorators";
import { RouteLibrary } from "../libraries/library.decorators";
import { WebhooksService } from "./webhooks.service";
import type { LibraryName } from "../../types/libraries/libraries.types";
import type { RawRequest } from "../../types/webhooks/webhooks.types";

/**
 * `POST /v1/providers/{provider}/webhooks/{external_id}`: signed notices of the
 * providers, each about the library its address names. The signature is the
 * credential.
 */
@Controller("v1/providers/:provider/webhooks")
export class WebhooksController {
    public constructor(private readonly webhooks: WebhooksService) {}

    /**
     * Receives a notice.
     *
     * @param library - The library: the provider and what identifies it there.
     * @param request - The request, with its raw body.
     * @returns That the notice was accepted.
     */
    @Post(":external_id")
    @HttpCode(202)
    @PublicRoute()
    @StreamBody()
    public async receive(@RouteLibrary() library: LibraryName, @Req() request: RawRequest): Promise<{ accepted: true }> {
        const body = request.rawBody ?? Buffer.from(typeof request.body === "string" ? request.body : JSON.stringify(request.body ?? {}));

        await this.webhooks.receive(library, request.headers, body, request.ip ?? "unknown");

        return { accepted: true };
    }
}
