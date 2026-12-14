import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, Req } from "@nestjs/common";
import { HalPages } from "../../../../shared/http/hal-pages";
import { CurrentIdentity, RequireScope } from "../../../auth/auth.decorators";
import { BunnyStorageZoneCreateSchema, BunnyVideoLibraryCreateSchema, BunnyVideoLibraryListQuerySchema, BunnyVideoLibraryIdSchema, BunnyVideoLibraryRegistrationSchema } from "./bunny-account.schemas";
import { BunnyAccountService } from "./bunny-account.service";
import type { Identity } from "../../../../types/auth/identity.types";
import type { HalPage } from "../../../../types/http/hal.types";
import type { RequestLike } from "../../../../types/http/problem.types";
import type { BunnyVideoLibrarySummary } from "../../../../types/providers/bunny-account.types";

/**
 * `/v1/providers/bunny-stream/video-libraries` and
 * `/v1/providers/bunny-storage/storage-zones`: the Bunny account, which
 * creates video libraries and storage zones and finds the video libraries of
 * the account. These routes speak as Bunny does, and exist only for Bunny. Every route needs
 * `libraries:admin` and `BUNNY_ACCOUNT_KEY`.
 */
@Controller("v1/providers")
export class BunnyAccountController {
    public constructor(
        private readonly account: BunnyAccountService,
        private readonly hal: HalPages,
    ) {}

    /**
     * One page of the video libraries of the account.
     *
     * @param query - The page.
     * @param request - The request, for the links.
     * @returns The page in HAL: the libraries and whether each one is registered.
     */
    @Get("bunny-stream/video-libraries")
    @RequireScope("libraries:admin")
    public async videoLibraries(@Query() query: unknown, @Req() request: RequestLike): Promise<HalPage<BunnyVideoLibrarySummary>> {
        const { page, limit } = BunnyVideoLibraryListQuerySchema.parse(query);

        return this.hal.page(HalPages.slice(await this.account.videoLibraries(), page, limit), request.url ?? "/v1/providers/bunny-stream/video-libraries");
    }

    /**
     * Creates a video library at Bunny and registers it.
     *
     * @param identity - The caller.
     * @param body - Its name and settings.
     * @returns The registered library.
     */
    @Post("bunny-stream/video-libraries")
    @HttpCode(201)
    @RequireScope("libraries:admin")
    public async createVideoLibrary(@CurrentIdentity() identity: Identity, @Body() body: unknown): Promise<Record<string, unknown>> {
        return await this.account.createVideoLibrary(identity, BunnyVideoLibraryCreateSchema.parse(body));
    }

    /**
     * Registers a video library that exists in the account.
     *
     * @param identity - The caller.
     * @param id - Its Bunny id.
     * @param body - Its settings.
     * @returns The registered library.
     */
    @Post("bunny-stream/video-libraries/:id/registration")
    @HttpCode(201)
    @RequireScope("libraries:admin")
    public async registerVideoLibrary(@CurrentIdentity() identity: Identity, @Param("id") id: string, @Body() body: unknown): Promise<Record<string, unknown>> {
        return await this.account.registerVideoLibrary(identity, BunnyVideoLibraryIdSchema.parse(id), BunnyVideoLibraryRegistrationSchema.parse(body ?? {}));
    }

    /**
     * Sets, at Bunny, the webhook of a video library registered here.
     *
     * @param identity - The caller.
     * @param id - Its Bunny id.
     * @returns The address set and the library.
     */
    @Put("bunny-stream/video-libraries/:id/webhook")
    @RequireScope("libraries:admin")
    public async setVideoLibraryWebhook(@CurrentIdentity() identity: Identity, @Param("id") id: string): Promise<Record<string, unknown>> {
        return await this.account.setVideoLibraryWebhook(identity, BunnyVideoLibraryIdSchema.parse(id));
    }

    /**
     * Creates a storage zone at Bunny and registers it.
     *
     * @param identity - The caller.
     * @param body - Its name, region and settings.
     * @returns The registered library.
     */
    @Post("bunny-storage/storage-zones")
    @HttpCode(201)
    @RequireScope("libraries:admin")
    public async createStorageZone(@CurrentIdentity() identity: Identity, @Body() body: unknown): Promise<Record<string, unknown>> {
        return await this.account.createStorageZone(identity, BunnyStorageZoneCreateSchema.parse(body));
    }
}
