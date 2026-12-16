import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Attachment } from "@prisma/client";
import type { z } from "zod";
import DatabaseClock from "../../database/database-clock";
import { PrismaService } from "../../database/prisma.service";
import { activeClient, runTransaction } from "../../database/transaction-context";
import EntityTags from "../../shared/http/entity-tags";
import { ProblemError } from "../../shared/http/problem.error";
import HashUtils from "../../shared/utils/hash.utils";
import { AuditService } from "../audit/audit.service";
import { EventOutbox } from "../events/event-outbox";
import FileMapper from "../files/file.mapper";
import type { FileWithLibrary } from "../../types/files/files.types";
import type { OpenLibrary } from "../../types/libraries/library-resolver.types";
import { FilesService } from "../files/files.service";
import { LibraryResolver } from "../libraries/library.resolver";
import { OrderAnswers } from "../orders/order-answers";
import type { AttachmentBatchSchema, AttachmentWriteSchema } from "../../shared/http/api.schemas";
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
 *
 * Every write and removal of the attachments of a file holds the row of the
 * file locked (`SELECT ... FOR UPDATE`) from the check of its conditions until
 * its sheets are saved, with the content written at the provider in between:
 * two writers cannot both pass a condition that only one of them should. A
 * batch is all or nothing as the service tells it: when the provider fails
 * half way, the attachments it had just created are removed again, those it
 * had overwritten are left with an `unknown` content (their fingerprint no
 * longer holds) and no sheet is changed otherwise.
 */
@Injectable()
export class AttachmentsService {
    private readonly logger = new Logger(AttachmentsService.name);

    public constructor(
        private readonly config: ConfigService,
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
     * The content of an attachment of a file, read from the provider. Reading
     * the content of an attachment whose content was unknown makes it known:
     * its fingerprint and size are kept, unless it changed meanwhile.
     *
     * @param file - The file.
     * @param attachment - Its attachment.
     * @returns The content.
     */
    public async read(file: FileWithLibrary, attachment: Attachment): Promise<Buffer> {
        const library = await this.resolver.openRow(file.library);
        const content = await library.provider.readAttachment(library.context, file.providerRef, attachment.providerRef);

        if (attachment.contentState === "unknown") {
            await this.prisma.attachment.updateMany({
                where: { id: attachment.id, contentState: "unknown", updatedAt: attachment.updatedAt },
                data: { contentState: "known", sha256: HashUtils.sha256(content), sizeBytes: content.length },
            });
        }

        return content;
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
        const [result] = await this.write(file, [{ ...body, kind, key, if_match: conditions.ifMatch, if_none_match: conditions.ifNoneMatch, fired_at: conditions.firedAt }], true);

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
        const [result] = await this.write(file, [{ ...item, if_match: conditions.ifMatch, if_none_match: conditions.ifNoneMatch, fired_at: conditions.firedAt }], true, receipt);

        this.audit.record({ subject: identity.subject, action: "put_attachment", target: `${item.kind}/${item.key}`, targetUuid: uuid, result: "ok" });

        return result!;
    }

    /**
     * Stores several attachments of one file with one write per item at the
     * provider and one transaction here. An item whose condition fails, judged
     * under the lock of the file, is not written and is reported as
     * `precondition_failed`; the others are stored.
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

        const stored = await this.write(file, body.items, false);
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
        const library = await this.resolver.openRow(file.library);

        await runTransaction(async (tx) => {
            await AttachmentsService.lock(file.id);

            const row = await tx.attachment.findUnique({ where: { fileId_kind_key: { fileId: file.id, kind, key } } });

            if (!row) throw ProblemError.notFound("Attachment");
            if (!AttachmentsService.conditionHolds(row, ifMatch, undefined)) throw ProblemError.preconditionFailed(`${kind}/${key} does not meet the condition of the request.`);

            await library.provider.removeAttachment(library.context, file.providerRef, row.providerRef);
            await tx.attachment.delete({ where: { id: row.id } });
            await this.outbox.record([{ name: "attachment_removed", body: { file: FileMapper.reference(file), attachment: FileMapper.attachmentReference(row) } }]);
        }, this.lockedFor(1));

        this.audit.record({ subject: identity.subject, action: "delete_attachment", target: `${kind}/${key}`, targetUuid: uuid, result: "ok" });
    }

    /**
     * Whether the conditions of a write hold for the attachment stored now, as
     * RFC 9110 evaluates them against its entity tag, the fingerprint of its
     * content: `If-Match` (`*` or a list) and `If-None-Match` (`*` or a
     * list).
     *
     * @param current - The attachment stored now, if any.
     * @param ifMatch - The `If-Match` of the request.
     * @param ifNoneMatch - The `If-None-Match` of the request.
     * @returns Whether the write may go on.
     */
    private static conditionHolds(current: Attachment | undefined, ifMatch: string | undefined, ifNoneMatch: string | undefined): boolean {
        const tag = current ? current.sha256 : undefined;

        return EntityTags.ifMatch(ifMatch, tag) && EntityTags.ifNoneMatch(ifNoneMatch, tag);
    }

    /**
     * Whether the attachment stored now holds a write asked for after this one.
     *
     * @param current - The attachment stored now, if any.
     * @param firedAt - When this write was asked for, when it is an order's.
     * @returns Whether it does, so that this write must not replace it.
     */
    private static superseded(current: Attachment | undefined, firedAt: Date | undefined): boolean {
        return Boolean(current?.firedAt && firedAt && current.firedAt > firedAt);
    }

    /**
     * Writes attachments under the lock of their file: checks the conditions
     * of every item against the sheets stored now, writes the contents of
     * those that pass at the provider and saves their sheets with their facts.
     * With `strict`, one condition that fails refuses the whole write with 412;
     * otherwise the items whose condition fails are left out.
     *
     * @param file - The file.
     * @param items - The attachments.
     * @param strict - Whether a failed condition refuses everything.
     * @param receipt - The order the write answers, when it answers one.
     * @returns The sheets of the items stored and whether each one was created.
     * @throws ProblemError 412 when a condition fails with `strict`; the error of the provider when a write fails, after undoing what it can.
     */
    private async write(file: FileWithLibrary, items: readonly (z.infer<typeof AttachmentWriteSchema> & { kind: string; key: string; if_match?: string; if_none_match?: string; fired_at?: Date })[], strict: boolean, receipt?: OrderReceipt): Promise<{ created: boolean; attachment: Attachment }[]> {
        const library = await this.resolver.openRow(file.library);

        library.provider.require("attachments");

        const prepared = items.map((item) => {
            const content = item.encoding === "base64" ? Buffer.from(item.content, "base64") : Buffer.from(item.content, "utf8");

            if (content.length > ATTACHMENT_MAX_BYTES) throw ProblemError.unprocessable("attachment_too_large", `${item.kind}/${item.key} is larger than 5 MiB.`);

            return { item, content, sha256: HashUtils.sha256(content) };
        });
        const outcome = await runTransaction(async (tx) => {
            await AttachmentsService.lock(file.id);

            const existing = await tx.attachment.findMany({ where: { fileId: file.id, OR: items.map((item) => ({ kind: item.kind, key: item.key })) } });
            const byId = new Map(existing.map((row) => [`${row.kind}/${row.key}`, row]));
            const passes = prepared.flatMap((one) => {
                const current = byId.get(`${one.item.kind}/${one.item.key}`);

                if (AttachmentsService.conditionHolds(current, one.item.if_match, one.item.if_none_match) && !AttachmentsService.superseded(current, one.item.fired_at)) return [{ ...one, current }];
                if (strict) throw ProblemError.preconditionFailed(`${one.item.kind}/${one.item.key} does not meet the condition of the request.`);

                return [];
            });
            const written: (typeof passes[number] & { providerRef: string })[] = [];

            for (const one of passes) {
                try {
                    const providerRef = await library.provider.putAttachment(library.context, file.providerRef, {
                        kind: one.item.kind,
                        key: one.item.key,
                        content: one.content,
                        mediaType: one.item.media_type,
                        language: one.item.language ?? null,
                        label: one.item.label ?? null,
                    });

                    written.push({ ...one, providerRef });
                } catch (error) {
                    await this.undo(library, file, [...written, one]);

                    return { failure: error };
                }
            }

            const results: { created: boolean; attachment: Attachment }[] = [];
            const events: OutboxEntry[] = [];
            const now = written.length > 0 ? await DatabaseClock.now() : null;

            for (const one of written) {
                const data = {
                    firedAt: one.item.fired_at ?? now,
                    label: one.item.label ?? null,
                    language: one.item.language ?? null,
                    origin: one.item.origin,
                    contentState: "known" as const,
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
                    events.push({ uuid: receipt.answerUuid, answer: true, name: "attachment_stored", body: { ...body, request: receipt.request, requester: receipt.requester } });
                    await OrderAnswers.remember(receipt.orderUuid, "attachment_stored");
                } else if (one.current?.sha256 !== one.sha256 || one.current?.origin !== one.item.origin || one.current?.language !== (one.item.language ?? null)) {
                    events.push({ name: "attachment_stored", body });
                }
            }

            await this.outbox.record(events);

            return { results };
        }, this.lockedFor(items.length));

        if ("failure" in outcome) throw outcome.failure;

        return outcome.results;
    }

    /**
     * Undoes a write the provider failed half way, inside its transaction: the
     * attachments it created are removed again, and those it may have
     * overwritten are marked with an unknown content. A removal that fails is
     * written to the log; the sheet of that attachment was never saved.
     *
     * @param library - The open library.
     * @param file - The file.
     * @param touched - The items written, and the one that failed.
     */
    private async undo(library: OpenLibrary, file: FileWithLibrary, touched: readonly { item: { kind: string; key: string }; current?: Attachment; providerRef?: string }[]): Promise<void> {
        for (const one of touched) {
            if (one.current || !one.providerRef) continue;

            await library.provider.removeAttachment(library.context, file.providerRef, one.providerRef).catch((error: unknown) => {
                this.logger.error(`Could not remove ${one.item.kind}/${one.item.key} of the file ${file.uuid} after a write failed half way: ${error instanceof Error ? error.message : String(error)}`);
            });
        }

        const overwritten = touched.flatMap((one) => (one.current ? [one.current.id] : []));

        if (overwritten.length > 0) await activeClient().attachment.updateMany({ where: { id: { in: overwritten } }, data: { contentState: "unknown", sha256: null } });
    }

    /**
     * Locks the row of a file until the transaction ends, so that its
     * attachments are written by one writer at a time.
     *
     * Raw SQL for correctness: Prisma has no `SELECT ... FOR UPDATE`.
     *
     * @param fileId - The internal id of the file.
     */
    private static async lock(fileId: bigint): Promise<void> {
        await activeClient().$queryRaw`SELECT "id" FROM "file_manager"."file" WHERE "id" = ${fileId} FOR UPDATE`;
    }

    /**
     * How long a transaction that writes attachments at the provider may last:
     * one call of `PROVIDER_TIMEOUT_MS` per item and one more.
     *
     * @param items - How many attachments it writes.
     * @returns The options of the transaction.
     */
    private lockedFor(items: number): { maxWait: number; timeout: number } {
        return { maxWait: 10_000, timeout: this.config.getOrThrow<number>("PROVIDER_TIMEOUT_MS") * (items + 1) + 5000 };
    }
}
