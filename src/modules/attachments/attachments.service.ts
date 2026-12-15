import { Injectable } from "@nestjs/common";
import type { Attachment } from "@prisma/client";
import type { z } from "zod";
import { PrismaService } from "../../database/prisma.service";
import { runTransaction } from "../../database/transaction-context";
import { ProblemError } from "../../shared/http/problem.error";
import HashUtils from "../../shared/utils/hash.utils";
import { AuditService } from "../audit/audit.service";
import { EventOutbox } from "../events/event-outbox";
import FileMapper from "../files/file.mapper";
import type { FileWithLibrary } from "../../types/files/files.types";
import { FilesService } from "../files/files.service";
import { LibraryResolver } from "../libraries/library.resolver";
import type { AttachmentBatchSchema, AttachmentWriteSchema } from "../../types/api/api.schemas";
import type { Identity } from "../../types/auth/identity.types";
import type { OutboxEntry } from "../../types/events/event.types";
import type { WriteConditions } from "../../types/attachments/attachments.types";
import type { OrderReceipt } from "../../types/orders/order.types";

/** The largest attachment accepted, after decoding. */
export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Attachments of files: small files attached to another one, a caption or a
 * thumbnail. Their content lives at the provider; the service keeps their sheet.
 *
 * A write can be conditional, so that nobody overwrites without meaning to: with
 * `If-None-Match: *` only if it does not exist, with `If-Match` only if it has not
 * changed since it was read.
 */
@Injectable()
export class AttachmentsService {
    public constructor(
        private readonly prisma: PrismaService,
        private readonly files: FilesService,
        private readonly resolver: LibraryResolver,
        private readonly outbox: EventOutbox,
        private readonly audit: AuditService,
    ) {}

    /**
     * The attachments of a file.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @param kind - When given, only the attachments of this kind.
     * @returns Their sheets.
     */
    public async list(identity: Identity, uuid: string, kind?: string): Promise<Record<string, unknown>[]> {
        const file = await this.files.find(identity, uuid);
        const rows = await this.prisma.attachment.findMany({ where: { fileId: file.id, ...(kind === undefined ? {} : { kind }) }, orderBy: [{ kind: "asc" }, { key: "asc" }] });

        return rows.map((row) => FileMapper.attachmentToApi(row));
    }

    /**
     * The sheet of an attachment.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @param kind - The kind of the attachment.
     * @param key - Its key.
     * @returns The sheet.
     */
    public async get(identity: Identity, uuid: string, kind: string, key: string): Promise<Attachment> {
        const file = await this.files.find(identity, uuid);
        const row = await this.prisma.attachment.findUnique({ where: { fileId_kind_key: { fileId: file.id, kind, key } } });

        if (!row) throw ProblemError.notFound("Attachment");

        return row;
    }

    /**
     * The content of an attachment, read from the provider.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @param kind - The kind of the attachment.
     * @param key - Its key.
     * @returns The sheet and the content.
     */
    public async content(identity: Identity, uuid: string, kind: string, key: string): Promise<{ row: Attachment; content: Buffer }> {
        const file = await this.files.find(identity, uuid);
        const row = await this.prisma.attachment.findUnique({ where: { fileId_kind_key: { fileId: file.id, kind, key } } });

        if (!row) throw ProblemError.notFound("Attachment");

        return { row, content: await this.read(file, row) };
    }

    /**
     * The attachments of one kind a file has now, as they are stored.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @param kind - The kind of the attachments.
     * @returns The file and their rows.
     * @throws ProblemError 404 when the file does not exist or may not be seen.
     */
    public async stored(identity: Identity, uuid: string, kind: string): Promise<{ file: FileWithLibrary; attachments: Attachment[] }> {
        const file = await this.files.find(identity, uuid);

        return { file, attachments: await this.prisma.attachment.findMany({ where: { fileId: file.id, kind } }) };
    }

    /**
     * The content of an attachment of a file, read from the provider.
     *
     * @param file - The file.
     * @param attachment - Its attachment.
     * @returns The content.
     */
    public async read(file: FileWithLibrary, attachment: Attachment): Promise<Buffer> {
        const library = await this.resolver.openRow(file.library);

        return await library.provider.readAttachment(library.context, file.providerRef, attachment.providerRef);
    }

    /**
     * Stores or replaces an attachment.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @param kind - The kind of the attachment.
     * @param key - Its key.
     * @param body - The attachment.
     * @param conditions - The conditions of the write.
     * @returns The sheet and whether it was created.
     */
    public async put(identity: Identity, uuid: string, kind: string, key: string, body: z.infer<typeof AttachmentWriteSchema>, conditions: WriteConditions): Promise<{ created: boolean; attachment: Attachment }> {
        const file = await this.files.find(identity, uuid);
        const [result] = await this.write(file, [{ ...body, kind, key, if_match: conditions.ifMatch, if_none_match: conditions.ifNoneMatch === "*" ? "*" : undefined }], true);

        this.audit.record({ subject: identity.subject, action: "put_attachment", target: `${kind}/${key}`, targetUuid: uuid, result: "ok" });

        return result!;
    }

    /**
     * The attachment stored now, if any.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @param kind - The kind of the attachment.
     * @param key - Its key.
     * @returns The sheet, or null when there is none.
     * @throws ProblemError 404 when the file does not exist or may not be seen.
     */
    public async current(identity: Identity, uuid: string, kind: string, key: string): Promise<Attachment | null> {
        const file = await this.files.find(identity, uuid);

        return await this.prisma.attachment.findUnique({ where: { fileId_kind_key: { fileId: file.id, kind, key } } });
    }

    /**
     * Stores an attachment for an order, under the conditions its policy
     * decided. Its `attachment_stored` is published even when nothing changed,
     * since it is the answer, and carries the request and the requester.
     *
     * @param identity - The identity of the order.
     * @param uuid - The file.
     * @param item - The attachment, with its kind and key.
     * @param conditions - The conditions of the write.
     * @param receipt - The request, the requester and the `uuid` of the answer.
     * @returns The sheet and whether it was created.
     * @throws ProblemError 412 when the attachment changed since the decision.
     */
    public async storeForOrder(identity: Identity, uuid: string, item: z.infer<typeof AttachmentWriteSchema> & { kind: string; key: string }, conditions: WriteConditions, receipt: OrderReceipt): Promise<{ created: boolean; attachment: Attachment }> {
        const file = await this.files.find(identity, uuid);
        const [result] = await this.write(file, [{ ...item, if_match: conditions.ifMatch, if_none_match: conditions.ifNoneMatch === "*" ? "*" : undefined }], true, receipt);

        this.audit.record({ subject: identity.subject, action: "put_attachment", target: `${item.kind}/${item.key}`, targetUuid: uuid, result: "ok" });

        return result!;
    }

    /**
     * Stores several attachments of one file with one write per item at the
     * provider and one transaction here. An item whose condition fails is not
     * written and is reported as `precondition_failed`; the others are stored.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @param body - The attachments.
     * @returns The outcome of each item, in order.
     */
    public async batch(identity: Identity, uuid: string, body: z.infer<typeof AttachmentBatchSchema>): Promise<Record<string, unknown>[]> {
        const file = await this.files.find(identity, uuid);
        const keys = new Set<string>();

        for (const item of body.items) {
            const id = `${item.kind}/${item.key}`;

            if (keys.has(id)) throw ProblemError.invalid(`${id} appears twice.`);

            keys.add(id);
        }

        const current = await this.prisma.attachment.findMany({ where: { fileId: file.id, OR: body.items.map((item) => ({ kind: item.kind, key: item.key })) } });
        const byId = new Map(current.map((row) => [`${row.kind}/${row.key}`, row]));
        const passes = body.items.filter((item) => AttachmentsService.conditionHolds(byId.get(`${item.kind}/${item.key}`), item.if_match, item.if_none_match));
        const stored = await this.write(file, passes, false);
        const byStored = new Map(stored.map((one) => [`${one.attachment.kind}/${one.attachment.key}`, one.attachment]));

        this.audit.record({ subject: identity.subject, action: "put_attachments", target: "attachments", targetUuid: uuid, result: "ok" });

        return body.items.map((item) => {
            const attachment = byStored.get(`${item.kind}/${item.key}`);

            return attachment
                ? { kind: item.kind, key: item.key, status: "stored", ...(attachment.sha256 ? { sha256: attachment.sha256 } : {}) }
                : { kind: item.kind, key: item.key, status: "precondition_failed" };
        });
    }

    /**
     * Deletes an attachment; with `If-Match`, only if it has not changed since
     * it was read.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @param kind - The kind of the attachment.
     * @param key - Its key.
     * @param ifMatch - The fingerprint it must have, when given.
     * @throws ProblemError 412 when the attachment does not have that fingerprint.
     */
    public async delete(identity: Identity, uuid: string, kind: string, key: string, ifMatch?: string): Promise<void> {
        const file = await this.files.find(identity, uuid);
        const row = await this.prisma.attachment.findUnique({ where: { fileId_kind_key: { fileId: file.id, kind, key } } });

        if (!row) throw ProblemError.notFound("Attachment");
        if (!AttachmentsService.conditionHolds(row, ifMatch, undefined)) throw ProblemError.preconditionFailed(`${kind}/${key} does not meet the condition of the request.`);

        const library = await this.resolver.openRow(file.library);

        await library.provider.removeAttachment(library.context, file.providerRef, row.providerRef);
        await runTransaction(async (tx) => {
            await tx.attachment.delete({ where: { id: row.id } });
            await this.outbox.record([{ name: "attachment_removed", body: { file: FileMapper.reference(file), attachment: FileMapper.attachmentReference(row) } }]);
        });

        this.audit.record({ subject: identity.subject, action: "delete_attachment", target: `${kind}/${key}`, targetUuid: uuid, result: "ok" });
    }

    /**
     * Whether the condition of a write holds for the attachment stored now.
     *
     * @param current - The attachment stored now, if any.
     * @param ifMatch - The fingerprint it must have.
     * @param ifNoneMatch - `*` when it must not exist.
     * @returns Whether the write may go on.
     */
    private static conditionHolds(current: Attachment | undefined, ifMatch: string | undefined, ifNoneMatch: string | undefined): boolean {
        if (ifNoneMatch === "*" && current) return false;
        if (ifMatch && (!current || current.sha256 !== ifMatch.replaceAll('"', ""))) return false;

        return true;
    }

    /**
     * Checks the conditions of every item, writes the contents at the provider and
     * saves the sheets with their facts in one transaction.
     *
     * @param file - The file.
     * @param items - The attachments.
     * @param checked - Whether the conditions are enforced.
     * @param receipt - The order the write answers, when it answers one.
     * @returns The sheets and whether each one was created.
     */
    private async write(file: FileWithLibrary, items: readonly (z.infer<typeof AttachmentWriteSchema> & { kind: string; key: string; if_match?: string; if_none_match?: "*" })[], checked: boolean, receipt?: OrderReceipt): Promise<{ created: boolean; attachment: Attachment }[]> {
        const library = await this.resolver.openRow(file.library);

        library.provider.require("attachments");

        const existing = await this.prisma.attachment.findMany({ where: { fileId: file.id, OR: items.map((item) => ({ kind: item.kind, key: item.key })) } });
        const byId = new Map(existing.map((row) => [`${row.kind}/${row.key}`, row]));
        const prepared = items.map((item) => {
            const content = item.encoding === "base64" ? Buffer.from(item.content, "base64") : Buffer.from(item.content, "utf8");
            const current = byId.get(`${item.kind}/${item.key}`);

            if (content.length > ATTACHMENT_MAX_BYTES) throw ProblemError.unprocessable("attachment_too_large", `${item.kind}/${item.key} is larger than 5 MiB.`);

            if (checked && !AttachmentsService.conditionHolds(current, item.if_match, item.if_none_match)) {
                throw ProblemError.preconditionFailed(`${item.kind}/${item.key} does not meet the condition of the request.`);
            }

            return { item, content, current, sha256: HashUtils.sha256(content) };
        });
        const stored: (typeof prepared[number] & { providerRef: string })[] = [];

        for (const one of prepared) {
            const providerRef = await library.provider.putAttachment(library.context, file.providerRef, {
                kind: one.item.kind,
                key: one.item.key,
                content: one.content,
                mediaType: one.item.media_type,
                language: one.item.language ?? null,
                label: one.item.label ?? null,
            });

            stored.push({ ...one, providerRef });
        }

        return await runTransaction(async (tx) => {
            const results: { created: boolean; attachment: Attachment }[] = [];
            const events: OutboxEntry[] = [];

            for (const one of stored) {
                const data = {
                    label: one.item.label ?? null,
                    language: one.item.language ?? null,
                    origin: one.item.origin,
                    sha256: one.sha256,
                    mediaType: one.item.media_type,
                    sizeBytes: one.content.length,
                    providerRef: one.providerRef,
                };
                const attachment = await tx.attachment.upsert({
                    where: { fileId_kind_key: { fileId: file.id, kind: one.item.kind, key: one.item.key } },
                    create: { fileId: file.id, kind: one.item.kind, key: one.item.key, ...data },
                    update: data,
                });

                results.push({ created: !one.current, attachment });

                const body = { file: FileMapper.reference(file), attachment: { ...FileMapper.attachmentReference(attachment), sha256: attachment.sha256 } };

                if (receipt) {
                    events.push({ uuid: receipt.answerUuid, name: "attachment_stored", body: { ...body, request: receipt.request, requester: receipt.requester } });
                } else if (one.current?.sha256 !== one.sha256 || one.current?.origin !== one.item.origin || one.current?.language !== (one.item.language ?? null)) {
                    events.push({ name: "attachment_stored", body });
                }
            }

            await this.outbox.record(events);

            return results;
        });
    }
}
