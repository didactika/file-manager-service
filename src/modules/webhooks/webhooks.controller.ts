import { Controller, HttpCode, Param, Post, Req } from "@nestjs/common";
import { PublicRoute } from "../auth/auth.decorators";
import { WebhooksService } from "./webhooks.service";

interface RawRequest {
    headers: Record<string, string | string[] | undefined>;
    rawBody?: Buffer;
    body?: unknown;
}

/**
 * `POST /v1/providers/{provider}/webhooks/{library}`: signed notices of the
 * providers. The signature is the credential.
 */
@Controller("v1/providers/:provider/webhooks")
export class WebhooksController {
    public constructor(private readonly webhooks: WebhooksService) {}

    /**
     * Receives a notice.
     *
     * @param provider - The provider.
     * @param library - The identifier the provider gives the library.
     * @param request - The request, with its raw body.
     * @returns That the notice was accepted.
     */
    @Post(":library")
    @HttpCode(202)
    @PublicRoute()
    public async receive(@Param("provider") provider: string, @Param("library") library: string, @Req() request: RawRequest): Promise<{ accepted: true }> {
        const body = request.rawBody ?? Buffer.from(typeof request.body === "string" ? request.body : JSON.stringify(request.body ?? {}));

        await this.webhooks.receive(provider, library, request.headers, body);

        return { accepted: true };
    }
}
