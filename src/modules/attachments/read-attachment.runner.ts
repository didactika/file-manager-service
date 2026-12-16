import { Injectable } from "@nestjs/common";
import type { Attachment, ProcessQueue } from "@prisma/client";
import { ProblemError } from "../../shared/http/problem.error";
import { AuditService } from "../audit/audit.service";
import FileMapper from "../files/file.mapper";
import { OrderAnswers } from "../orders/order-answers";
import { OrderAccess } from "../orders/order-access";
import AttachmentChoice from "./attachment-choice";
import { AttachmentsService } from "./attachments.service";
import type { NamedAttachment } from "../../types/attachments/attachments.types";
import type { AttachmentReadRefusalCode, FileManagerEvent } from "../../types/events/event.types";
import type { FileWithLibrary } from "../../types/files/files.types";
import type { ReadAttachmentDetails } from "../../types/queue/process-details.types";
import type { ProcessOutcome, ProcessRunner } from "../../types/queue/process-queue.types";

/** The largest content `attachment_read` carries: a message on the bus stays small. */
export const READ_ATTACHMENT_MAX_BYTES = 1024 * 1024;

/**
 * Runs the order `read_attachment`: finds the attachment the order names, by
 * its key or by its language, reads its content from the provider and
 * publishes `attachment_read` with its sheet and the content as text; or
 * publishes `attachment_read_refused` and why.
 *
 * The content travels in the answer, so it is text in UTF-8 and at most
 * {@link READ_ATTACHMENT_MAX_BYTES}, and the whole answer at most
 * `EVENT_MAX_BYTES`. A provider that cannot give the content now is retried by
 * the queue; the order is answered once however often the job runs.
 */
@Injectable()
export class ReadAttachmentRunner implements ProcessRunner {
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
        const details = process.details as unknown as ReadAttachmentDetails;

        if (await this.answers.answered(details.orderUuid)) return { id: process.id, result: "succeeded", reason: "already answered" };

        const named = details.attachment;
        let file: FileWithLibrary;
        let stored: Attachment[];

        try {
            ({ file, attachments: stored } = await this.attachments.stored(this.access.identityOf(details, "read_attachment"), details.fileUuid, named.kind));
        } catch (error) {
            if (error instanceof ProblemError && (error.status === 404 || error.status === 410)) return await this.refuse(process, details, "file_not_found", "The file does not exist.");

            throw error;
        }

        const attachment = AttachmentChoice.of(stored, named);

        if (!attachment) return await this.refuse(process, details, "attachment_not_found", ReadAttachmentRunner.missing(named));
        if (attachment.sizeBytes > READ_ATTACHMENT_MAX_BYTES) return await this.refuse(process, details, "attachment_too_large", "The attachment is larger than 1 MiB.");

        let content: Buffer;

        try {
            content = await this.attachments.read(file, attachment);
        } catch (error) {
            return { id: process.id, result: "retry", reason: "the provider could not give the attachment", error: error instanceof Error ? error : new Error(String(error)) };
        }

        if (content.length > READ_ATTACHMENT_MAX_BYTES) return await this.refuse(process, details, "attachment_too_large", "The attachment is larger than 1 MiB.");

        const text = ReadAttachmentRunner.textOf(content);

        if (text === null) return await this.refuse(process, details, "attachment_not_text", "The content of the attachment is not text in UTF-8.");

        const answer: FileManagerEvent = {
            name: "attachment_read",
            body: { ...OrderAnswers.originOf(details), file: { uuid: file.uuid }, attachment: FileMapper.attachmentSheet(attachment), content: text },
        };

        if (!this.answers.fits(answer)) return await this.refuse(process, details, "attachment_too_large", "The attachment does not fit in one message.");

        await this.answers.answer(details.orderUuid, answer);

        this.audit.record({ subject: this.access.identityOf(details, "read_attachment").subject, action: "read_attachment", target: `${attachment.kind}/${attachment.key}`, targetUuid: file.uuid, result: "ok" });

        return { id: process.id, result: "succeeded", reason: `read ${attachment.kind}/${attachment.key}` };
    }

    private async refuse(process: ProcessQueue, details: ReadAttachmentDetails, code: AttachmentReadRefusalCode, message: string): Promise<ProcessOutcome> {
        await this.answers.answer(details.orderUuid, {
            name: "attachment_read_refused",
            body: {
                ...OrderAnswers.originOf(details),
                file: { uuid: details.fileUuid },
                attachment: details.attachment,
                failure: { reason_code: code, message, retryable: false },
            },
        });

        this.audit.record({ subject: this.access.identityOf(details, "read_attachment").subject, action: "read_attachment", target: AttachmentChoice.describe(details.attachment), targetUuid: details.fileUuid, result: code });

        return { id: process.id, result: "succeeded", reason: `refused: ${code}` };
    }

    /**
     * The content as text, when it is text: valid UTF-8 without the NUL
     * character, which a message stored as JSON cannot carry.
     *
     * @param content - The content.
     * @returns The text, or null when the content is not text.
     */
    private static textOf(content: Buffer): string | null {
        try {
            const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(content);

            return text.includes("\u0000") ? null : text;
        } catch {
            return null;
        }
    }

    private static missing(named: NamedAttachment): string {
        const origin = named.origin ? `${named.origin} ` : "";

        return named.key === undefined
            ? `The file has no ${origin}attachment of the kind ${named.kind} in the language ${named.language ?? ""}.`
            : `The file has no ${origin}attachment ${named.kind}/${named.key}.`;
    }
}
