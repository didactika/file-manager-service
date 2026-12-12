import { Module } from "@nestjs/common";
import { DomainModule } from "../domain.module";
import { FileManagerWorker } from "./file-manager.worker";
import { BatchRunner } from "./runners/batch.runner";
import { LibrarySyncPageRunner } from "./runners/library-sync-page.runner";
import { LibrarySyncRunner } from "./runners/library-sync.runner";
import { ProviderNotificationRunner } from "./runners/provider-notification.runner";
import { RetentionRunner } from "./runners/retention.runner";
import { UploadVerificationRunner } from "./runners/upload-verification.runner";

/**
 * The background worker and the runner of each type of job.
 */
@Module({
    imports: [DomainModule],
    providers: [FileManagerWorker, ProviderNotificationRunner, UploadVerificationRunner, LibrarySyncRunner, LibrarySyncPageRunner, BatchRunner, RetentionRunner],
    exports: [FileManagerWorker],
})
export class WorkerModule {}
