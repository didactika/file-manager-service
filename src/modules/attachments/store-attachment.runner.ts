import { Injectable } from "@nestjs/common";
import type { ProcessQueue } from "@prisma/client";
import { ProblemError } from "../../shared/http/problem.error";
import { AuditService } from "../audit/audit.service";
import { ProviderError } from "../providers/core/provider.error";
import { OrderAnswers } from "../orders/order-answers";
import { OrderAccess } from "../orders/order-access";
import AttachmentReplacePolicy from "./attachment-replace-policy";
import { AttachmentsService } from "./attachments.service";
import type { AttachmentRefusalCode } from "../../types/events/event.types";
import type { StoreAttachmentDetails } from "../../types/queue/process-details.types";
import type { ProcessOutcome, ProcessRunner } from "../../types/queue/process-queue.types";

/** How many times the decision is made again when a person changed the attachment meanwhile. */
const DECISIONS = 3;

/**
 * Runs the order `store_attachment`: decides from its `replace` and the
 * attachment stored now, writes it under the conditions of that decision and
 * publishes `attachment_stored` with the request and the requester; or
 * publishes `attachment_refused` and why.
 *
 * When the attachment changes between the decision and the write, the write
 * is refused by its conditions and the decision is made again on what is
 * there now. A provider that cannot be written now is retried by the queue;
 * the order is answered once however often the job runs.
 */
@Injectable()
export class StoreAttachmentRunner implements ProcessRunner {
    public constructor(
        private readonly attachments: AttachmentsService,
        private readonly answers: OrderAnswers,
        private readonly audit: AuditService,
        private readonly access: OrderAccess,
    ) {}

    /**
     * Runs the job.
     *
     * @param process - The job.
     * @returns How it went.
     */
    public async run(process: ProcessQueue): Promise<ProcessOutcome> {
        const details = process.details as unknown as StoreAttachmentDetails;

        if (await this.answers.answered(details.orderUuid)) return { id: process.id, result: "succeeded", reason: "already answered" };

        const identity = this.access.identityOf(details, "store_attachment");
        const { kind, key } = details.attachment;

        for (let decision = 0; decision < DECISIONS; decision++) {
            try {
                const verdict = AttachmentReplacePolicy.decide(await this.attachments.current(identity, details.fileUuid, kind, key), details.replace, details.firedAt ? new Date(details.firedAt) : undefined);

                if (!verdict.write) return await this.refuse(process, details, verdict.reason, verdict.message);

                const stored = await this.attachments.storeForOrder(identity, details.fileUuid, details.attachment, verdict.conditions, {
                    ...OrderAnswers.originOf(details),
                    orderUuid: details.orderUuid,
                    answerUuid: OrderAnswers.uuidOf(details.orderUuid, "answer"),
                });

                return { id: process.id, result: "succeeded", reason: stored.created ? "created" : "replaced" };
            } catch (error) {
                if (error instanceof ProviderError || !(error instanceof ProblemError)) {
                    return { id: process.id, result: "retry", reason: "the provider could not store the attachment", error: error instanceof Error ? error : new Error(String(error)) };
                }

                if (error.status === 412) continue;
                if (error.status === 404 || error.status === 410) return await this.refuse(process, details, "file_not_found", "The file does not exist.");

                return await this.refuse(process, details, "invalid_attachment", error.detail ?? "The attachment cannot be stored.");
            }
        }

        return { id: process.id, result: "retry", reason: "the attachment kept changing while it was written", error: new Error("The attachment changed during every decision") };
    }

    private async refuse(process: ProcessQueue, details: StoreAttachmentDetails, code: AttachmentRefusalCode, message: string): Promise<ProcessOutcome> {
        await this.answers.answer(details.orderUuid, {
            name: "attachment_refused",
            body: {
                ...OrderAnswers.originOf(details),
                file: { uuid: details.fileUuid },
                attachment: { kind: details.attachment.kind, key: details.attachment.key },
                failure: { reason_code: code, message, retryable: false },
            },
        });

        this.audit.record({ subject: this.access.identityOf(details, "store_attachment").subject, action: "put_attachment", target: `${details.attachment.kind}/${details.attachment.key}`, targetUuid: details.fileUuid, result: code });

        return { id: process.id, result: "succeeded", reason: `refused: ${code}` };
    }
}
