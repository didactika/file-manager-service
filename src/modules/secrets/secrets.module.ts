import { Module } from "@nestjs/common";
import { SecretStore } from "./secret-store.service";

/**
 * The store of the credentials of the providers.
 */
@Module({
    providers: [SecretStore],
    exports: [SecretStore],
})
export class SecretsModule {}
