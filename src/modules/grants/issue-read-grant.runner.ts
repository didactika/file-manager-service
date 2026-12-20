import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ProcessQueue } from "@prisma/client";
import { runTransaction } from "../../database/transaction-context";
import { ProblemError } from "../../shared/http/problem.error";
import { AuditService } from "../audit/audit.service";
import { FieldSealer } from "../events/security/field-sealer";
import { FilesService } from "../files/files.service";
import { OrderAnswers } from "../orders/order-answers";
import { OrderAccess } from "../orders/order-access";
import { GrantsService } from "./grants.service";
import { RenditionPicker } from "./rendition-picker";
import type { ReadGrantRefusalCode } from "../../types/events/event.types";
import type { FileWithLibrary } from "../../types/files/files.types";
import type { IssueReadGrantDetails } from "../../types/queue/process-details.types";
import type { ProcessOutcome, ProcessRunner } from "../../types/queue/process-queue.types";

/**
 * Runs the order `issue_read_grant`: checks the file and its rendition, issues
 * the grant and publishes `read_grant_issued` in the same transaction, with the
 * address sealed for the requester; or publishes `read_grant_refused` and why.
 *
 * `rendition: "audio"` reads the lightest rendition with audio that can be read
 * now. Renditions the provider cannot tell now are retried by the queue; the
 * order is answered once however often the job runs.
 *
 * A file whose content has not arrived yet, or that its provider is still
 * preparing, is waited for: the job looks again every `ORDER_PENDING_RETRY_MS`
 * and answers only when the grant is issued or the order cannot be met, such
 * as a file that failed or expired. A job that waits past the ceiling of the
 * worker answers `retries_exhausted`.
 */
@Injectable()
export class IssueReadGrantRunner implements ProcessRunner {
    public constructor(
        private readonly config: ConfigService,
        private readonly files: FilesService,
        private readonly grants: GrantsService,
        private readonly answers: OrderAnswers,
        private readonly sealer: FieldSealer,
        private readonly audit: AuditService,
        private readonly access: OrderAccess,
        private readonly picker: RenditionPicker,
    ) {}

    /**
     * Runs the job.
     *
     * @param process - The job.
     * @returns How it went.
     */
    public async run(process: ProcessQueue): Promise<ProcessOutcome> {
        const details = process.details as unknown as IssueReadGrantDetails;

        if (await this.answers.answered(details.orderUuid)) return { id: process.id, result: "succeeded", reason: "already answered" };

        const identity = this.access.identityOf(details, "issue_read_grant");
        let file: FileWithLibrary;

        try {
            file = await this.files.find(identity, details.fileUuid);
        } catch (error) {
            if (error instanceof ProblemError && (error.status === 404 || error.status === 410)) return await this.refuse(process, details, "file_not_found", "The file does not exist.", false);

            throw error;
        }

        if (file.status === "pending_upload" || file.status === "processing") {
            return { id: process.id, result: "notYet", reason: `the file is ${file.status}`, retryAfterMs: this.config.getOrThrow<number>("ORDER_PENDING_RETRY_MS") };
        }

        if (file.status !== "available") return await this.refuse(process, details, "file_not_available", `The file is ${file.status}; its content will not be available.`, false);

        let rendition = details.rendition;

        if (rendition !== "original") {
            let renditions;

            try {
                renditions = await this.grants.renditionsOf(file);
            } catch (error) {
                return { id: process.id, result: "retry", reason: "the renditions could not be read", error: error instanceof Error ? error : new Error(String(error)) };
            }

            if (rendition === "audio") {
                const chosen = await this.picker.lightestWithAudio(file, renditions);

                if (!chosen) return await this.refuse(process, details, "no_audio", "No rendition of the file has audio.", false);

                rendition = chosen.key;
            } else if (!renditions.some((one) => one.key === rendition)) {
                return await this.refuse(process, details, "rendition_not_found", `The file has no rendition ${rendition}.`, false);
            }
        }

        const type = `${this.config.getOrThrow<string>("EVENT_NAMESPACE")}.read_grant_issued`;

        await runTransaction(async () => {
            const { grant, url } = await this.grants.issue(identity, file, {
                rendition,
                expiresInSeconds: details.expiresInSeconds,
                maxUses: details.maxUses,
                uuid: OrderAnswers.uuidOf(details.orderUuid, "grant"),
                requester: details.requester,
            });

            await this.answers.answer(details.orderUuid, {
                name: "read_grant_issued",
                body: {
                    ...OrderAnswers.originOf(details),
                    file: { uuid: file.uuid },
                    grant: {
                        uuid: grant.uuid,
                        rendition: grant.rendition,
                        url: this.sealer.seal(url, details.requester, type, "grant.url"),
                        expires_at: grant.expiresAt.toISOString(),
                        max_uses: grant.maxUses,
                    },
                },
            });
        });

        this.audit.record({ subject: identity.subject, action: "create_grant", target: "file", targetUuid: file.uuid, result: "ok" });

        return { id: process.id, result: "succeeded", reason: `granted ${rendition}` };
    }

    private async refuse(process: ProcessQueue, details: IssueReadGrantDetails, code: ReadGrantRefusalCode, message: string, retryable: boolean): Promise<ProcessOutcome> {
        await this.answers.answer(details.orderUuid, {
            name: "read_grant_refused",
            body: { ...OrderAnswers.originOf(details), file: { uuid: details.fileUuid }, failure: { reason_code: code, message, retryable } },
        });

        this.audit.record({ subject: this.access.identityOf(details, "issue_read_grant").subject, action: "create_grant", target: "file", targetUuid: details.fileUuid, result: code });

        return { id: process.id, result: "succeeded", reason: `refused: ${code}` };
    }
}
