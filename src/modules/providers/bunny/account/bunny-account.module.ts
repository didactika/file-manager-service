import { Module } from "@nestjs/common";
import { DomainModule } from "../../../domain.module";
import { SecretsModule } from "../../../secrets/secrets.module";
import { BunnyAccountClient } from "./bunny-account.client";
import { BunnyAccountController } from "./bunny-account.controller";
import { BunnyAccountService } from "./bunny-account.service";
import { BunnyAccountSettings } from "./bunny-account.settings";
import { HalPages } from "../../../../shared/http/hal-pages";

/**
 * The Bunny account: its settings (`BUNNY_ACCOUNT_KEY`, `BUNNY_ACCOUNT_API_URL`),
 * its client and the routes of Bunny under `/v1/providers`. Everything about the account lives
 * here, apart from the provider modules, which work with the key of each
 * library.
 */
@Module({
    imports: [DomainModule, SecretsModule],
    controllers: [BunnyAccountController],
    providers: [BunnyAccountSettings, BunnyAccountClient, BunnyAccountService, HalPages],
})
export class BunnyAccountModule {}
