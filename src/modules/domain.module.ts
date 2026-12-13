import { Module } from "@nestjs/common";
import { AttachmentsService } from "./attachments/attachments.service";
import { AuditModule } from "./audit/audit.module";
import { EventsModule } from "./events/events.module";
import { FileStateService } from "./files/file-state.service";
import { FilesService } from "./files/files.service";
import { FoldersService } from "./folders/folders.service";
import { GrantsService } from "./grants/grants.service";
import { LibrariesService } from "./libraries/libraries.service";
import { LibraryResolver } from "./libraries/library.resolver";
import { OrderAnswers } from "./orders/order-answers";
import { ProvidersModule } from "./providers/providers.module";
import { QueueModule } from "./queue/queue.module";
import { SecretsModule } from "./secrets/secrets.module";
import { TasksService } from "./tasks/tasks.service";
import { UploadsService } from "./uploads/uploads.service";
import { WebhooksService } from "./webhooks/webhooks.service";

const SERVICES = [
    LibraryResolver,
    LibrariesService,
    FileStateService,
    FilesService,
    FoldersService,
    AttachmentsService,
    GrantsService,
    UploadsService,
    WebhooksService,
    TasksService,
    OrderAnswers,
];

/**
 * The domain of the service: libraries, files, folders, attachments, grants,
 * uploads, notices, tasks and the answers to orders, over the provider modules. The API and the worker
 * both build on it; neither reaches the providers by another way.
 */
@Module({
    imports: [ProvidersModule, SecretsModule, QueueModule, AuditModule, EventsModule],
    providers: SERVICES,
    exports: [...SERVICES, ProvidersModule, QueueModule, AuditModule, EventsModule],
})
export class DomainModule {}
