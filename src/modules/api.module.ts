import { Module } from "@nestjs/common";
import { APP_FILTER, APP_INTERCEPTOR } from "@nestjs/core";
import { ConfigService } from "@nestjs/config";
import { ContractDocuments } from "./contracts/contract-documents";
import { ContractsController } from "./contracts/contracts.controller";
import { AttachmentsController } from "./attachments/attachments.controller";
import { AuthModule } from "./auth/auth.module";
import { DomainModule } from "./domain.module";
import { FilesController } from "./files/files.controller";
import { FoldersController } from "./folders/folders.controller";
import { GrantStreamWatch } from "./grants/grant-stream-watch";
import { GrantsController } from "./grants/grants.controller";
import { LibrariesController } from "./libraries/libraries.controller";
import { OperationsController } from "./operations/operations.controller";
import { OperationsService } from "./operations/operations.service";
import { BunnyAccountModule } from "./providers/bunny/account/bunny-account.module";
import { ProvidersController } from "./providers/providers.controller";
import { FormUploadService } from "./uploads/form-upload.service";
import { HalPages } from "../shared/http/hal-pages";
import { TasksController } from "./tasks/tasks.controller";
import { FormUploadController } from "./uploads/form-upload.controller";
import { UploadsController } from "./uploads/uploads.controller";
import { NoticeLimiter } from "./webhooks/notice-limiter";
import { WebhooksController } from "./webhooks/webhooks.controller";
import { WebhooksService } from "./webhooks/webhooks.service";
import { ProblemFilter } from "../shared/http/problem.filter";
import { RequestInputInterceptor } from "../shared/http/request-input.interceptor";

/**
 * The HTTP API v1. Every route goes through authentication, which also keeps
 * to `RATE_LIMIT_PER_MINUTE` requests per identity, failed authentications
 * per address and requests per address to the routes without credential (see
 * `AuthGuard`), and then through the check of its input.
 */
@Module({
    imports: [
        DomainModule,
        AuthModule,
        BunnyAccountModule,
    ],
    controllers: [
        ProvidersController,
        LibrariesController,
        FilesController,
        FoldersController,
        AttachmentsController,
        GrantsController,
        UploadsController,
        FormUploadController,
        WebhooksController,
        TasksController,
        OperationsController,
        ContractsController,
    ],
    providers: [
        OperationsService,
        ContractDocuments,
        FormUploadService,
        GrantStreamWatch,
        NoticeLimiter,
        WebhooksService,
        HalPages,
        { provide: APP_INTERCEPTOR, useClass: RequestInputInterceptor },
        { provide: APP_FILTER, inject: [ConfigService], useFactory: (config: ConfigService) => new ProblemFilter(config.getOrThrow<string>("PUBLIC_BASE_URL")) },
    ],
})
export class ApiModule {}
