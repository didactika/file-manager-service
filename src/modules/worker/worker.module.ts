import { Module } from "@nestjs/common";
import { ReadAttachmentRunner } from "../attachments/read-attachment.runner";
import { StoreAttachmentRunner } from "../attachments/store-attachment.runner";
import { ServiceKeyStore } from "../auth/service-key.store";
import { DomainModule } from "../domain.module";
import { IssueReadGrantRunner } from "../grants/issue-read-grant.runner";
import { RevokeReadGrantRunner } from "../grants/revoke-read-grant.runner";
import { OrderAccess } from "../orders/order-access";
import { FileManagerWorker } from "./file-manager.worker";
import { LibrarySyncScheduler } from "./library-sync.scheduler";
import { RequesterCheck } from "./requester-check";
import { UndeliverableAnswers } from "./undeliverable-answers";
import { BatchRunner } from "./runners/batch.runner";
import { LibrarySyncPageRunner } from "./runners/library-sync-page.runner";
import { LibrarySyncRunner } from "./runners/library-sync.runner";
import { ProviderNotificationRunner } from "./runners/provider-notification.runner";
import { ProviderObjectRemovalRunner } from "./runners/provider-object-removal.runner";
import { RetentionRunner } from "./runners/retention.runner";
import { UploadVerificationRunner } from "./runners/upload-verification.runner";

/**
 * The background worker and the runner of each type of job, the orders taken
 * from the bus included.
 */
@Module({
    imports: [DomainModule],
    providers: [FileManagerWorker, LibrarySyncScheduler, ServiceKeyStore, RequesterCheck, OrderAccess, UndeliverableAnswers, ProviderNotificationRunner, UploadVerificationRunner, LibrarySyncRunner, LibrarySyncPageRunner, BatchRunner, RetentionRunner, IssueReadGrantRunner, RevokeReadGrantRunner, StoreAttachmentRunner, ReadAttachmentRunner, ProviderObjectRemovalRunner],
    exports: [FileManagerWorker],
})
export class WorkerModule {}
