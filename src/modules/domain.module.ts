import { Module } from "@nestjs/common";
import { AttachmentsService } from "./attachments/attachments.service";
import { AuditModule } from "./audit/audit.module";
import { EventOutbox } from "./events/event-outbox";
import { FileStateService } from "./files/file-state.service";
import { FilesService } from "./files/files.service";
import { FoldersService } from "./folders/folders.service";
import { GrantsService } from "./grants/grants.service";
import { LibrariesService } from "./libraries/libraries.service";
import { LibraryResolver } from "./libraries/library.resolver";
import { ProvidersModule } from "./providers/providers.module";
import { QueueModule } from "./queue/queue.module";
import { SecretsModule } from "./secrets/secrets.module";
import { TasksService } from "./tasks/tasks.service";
import { UploadsService } from "./uploads/uploads.service";
import { WebhooksService } from "./webhooks/webhooks.service";

const SERVICES = [
    EventOutbox,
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
];

/**
 * The domain of the service: libraries, files, folders, attachments, grants,
 * uploads, notices and tasks, over the provider modules. The API and the worker
 * both build on it; neither reaches the providers by another way.
 */
@Module({
    imports: [ProvidersModule, SecretsModule, QueueModule, AuditModule],
    providers: SERVICES,
    exports: [...SERVICES, ProvidersModule, QueueModule, AuditModule],
})
export class DomainModule {}
