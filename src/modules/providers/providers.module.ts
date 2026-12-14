import { Module } from "@nestjs/common";
import { AzureBlobProvider } from "./azure/azure-blob.provider";
import { BunnyStorageProvider } from "./bunny/bunny-storage.provider";
import { BunnyStreamProvider } from "./bunny/bunny-stream.provider";
import { ProviderCallsService } from "./core/provider-calls.service";
import { ProviderCatalogue } from "./core/provider-catalogue";
import { ProviderRegistry, STORAGE_PROVIDERS } from "./core/provider-registry";
import { GcsProvider } from "./gcs/gcs.provider";
import { LocalProvider } from "./local/local.provider";
import { S3Provider } from "./s3/s3.provider";
import { WebdavProvider } from "./webdav/webdav.provider";
import type { StorageProvider } from "./core/storage-provider";

const MODULES = [LocalProvider, S3Provider, GcsProvider, AzureBlobProvider, WebdavProvider, BunnyStorageProvider, BunnyStreamProvider];

/**
 * The provider modules and the registry that hands them out.
 *
 * Adding a provider is adding a class that extends `StorageProvider` (or
 * `ObjectStoreProvider` for a store of objects under keys) and listing it here.
 */
@Module({
    providers: [
        ProviderCallsService,
        ...MODULES,
        {
            provide: STORAGE_PROVIDERS,
            useFactory: (...modules: StorageProvider[]) => modules,
            inject: MODULES,
        },
        ProviderRegistry,
        ProviderCatalogue,
    ],
    exports: [ProviderRegistry, ProviderCatalogue, ProviderCallsService],
})
export class ProvidersModule {}
