import { Module } from "@nestjs/common";
import { AttachmentsService } from "./attachments/attachments.service";
import { AuditModule } from "./audit/audit.module";
import { EventsModule } from "./events/events.module";
import { FileStateService } from "./files/file-state.service";
import { FileNameSearch } from "./files/file-name-search";
import { FilesService } from "./files/files.service";
import { ProviderCleanup } from "./files/provider-cleanup";
import { RenditionsCache } from "./files/renditions-cache";
import { FoldersService } from "./folders/folders.service";
import { GrantsService } from "./grants/grants.service";
import { RenditionPicker } from "./grants/rendition-picker";
import { LibrariesService } from "./libraries/libraries.service";
import { LibraryResolver } from "./libraries/library.resolver";
import { OrderAnswers } from "./orders/order-answers";
import { ProvidersModule } from "./providers/providers.module";
import { QueueModule } from "./queue/queue.module";
import { SecretsModule } from "./secrets/secrets.module";
import { TasksService } from "./tasks/tasks.service";
import { UploadsService } from "./uploads/uploads.service";

const SERVICES = [
    LibraryResolver,
    LibrariesService,
    RenditionsCache,
    FileStateService,
    ProviderCleanup,
    FileNameSearch,
    FilesService,
    FoldersService,
    AttachmentsService,
    GrantsService,
    RenditionPicker,
    UploadsService,
    TasksService,
    OrderAnswers,
];

/**
 * The domain of the service: libraries, files, folders, attachments, grants,
 * uploads, tasks and the answers to orders, over the provider modules. The API and the worker
 * both build on it; neither reaches the providers by another way.
 */
@Module({
    imports: [ProvidersModule, SecretsModule, QueueModule, AuditModule, EventsModule],
    providers: SERVICES,
    exports: [...SERVICES, ProvidersModule, QueueModule, AuditModule, EventsModule],
})
export class DomainModule {}
