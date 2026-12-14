import { Body, Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import { CurrentIdentity, RequireScope } from "../../../auth/auth.decorators";
import { BunnyStorageZoneCreateSchema, BunnyVideoLibraryCreateSchema, BunnyVideoLibraryIdSchema, BunnyVideoLibraryRegistrationSchema } from "./bunny-account.schemas";
import { BunnyAccountService } from "./bunny-account.service";
import type { Identity } from "../../../../types/auth/identity.types";
import type { BunnyVideoLibrarySummary } from "../../../../types/providers/bunny-account.types";

/**
 * `/v1/bunny`: the Bunny account, which creates video libraries and storage
 * zones and finds the video libraries of the account. Every route needs
 * `libraries:admin` and `BUNNY_ACCOUNT_KEY`.
 */
@Controller("v1/bunny")
export class BunnyAccountController {
    public constructor(private readonly account: BunnyAccountService) {}

    /**
     * The video libraries of the account.
     *
     * @returns The libraries and whether each one is registered.
     */
    @Get("video-libraries")
    @RequireScope("libraries:admin")
    public async videoLibraries(): Promise<{ items: BunnyVideoLibrarySummary[] }> {
        return { items: await this.account.videoLibraries() };
    }

    /**
     * Creates a video library at Bunny and registers it.
     *
     * @param identity - The caller.
     * @param body - Its name and settings.
     * @returns The registered library.
     */
    @Post("video-libraries")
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
    @Post("video-libraries/:id/registration")
    @HttpCode(201)
    @RequireScope("libraries:admin")
    public async registerVideoLibrary(@CurrentIdentity() identity: Identity, @Param("id") id: string, @Body() body: unknown): Promise<Record<string, unknown>> {
        return await this.account.registerVideoLibrary(identity, BunnyVideoLibraryIdSchema.parse(id), BunnyVideoLibraryRegistrationSchema.parse(body ?? {}));
    }

    /**
     * Creates a storage zone at Bunny and registers it.
     *
     * @param identity - The caller.
     * @param body - Its name, region and settings.
     * @returns The registered library.
     */
    @Post("storage-zones")
    @HttpCode(201)
    @RequireScope("libraries:admin")
    public async createStorageZone(@CurrentIdentity() identity: Identity, @Body() body: unknown): Promise<Record<string, unknown>> {
        return await this.account.createStorageZone(identity, BunnyStorageZoneCreateSchema.parse(body));
    }
}
