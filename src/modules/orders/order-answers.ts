import { Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { PrismaService } from "../../database/prisma.service";
import { activeClient, runTransaction } from "../../database/transaction-context";
import StorableText from "../../shared/utils/storable-text.utils";
import { EventOutbox } from "../events/event-outbox";
import type { FileManagerEvent, OrderOriginBody } from "../../types/events/event.types";
import type { OrderOriginDetails } from "../../types/queue/process-details.types";

/**
 * The answer to an order: one event, `read_grant_issued`, `read_grant_refused`,
 * `read_grant_revoked`, `read_grant_revocation_refused`,
 * `attachment_stored`, `attachment_refused`, `attachment_read` or
 * `attachment_read_refused`, written once per order however often its job runs.
 *
 * The `uuid` of the answer is derived from the `uuid` of the order, so the
 * outbox itself refuses a second answer. Every answer is also kept in
 * `operations.order_answer`, in the same transaction: a job that runs again
 * after its answer was saved finds it there and stops, even when the message
 * has long left the outbox. Answers a requester waits for are marked as such in
 * the outbox, so that the publisher keeps one nobody takes instead of settling
 * it. Nobody waits for the answers to a revocation: the grants are revoked
 * already, so one nobody takes is settled like any other fact.
 */
@Injectable()
export class OrderAnswers {
    /** The answers no requester waits for. */
    private static readonly UNAWAITED: ReadonlySet<FileManagerEvent["name"]> = new Set<FileManagerEvent["name"]>(["read_grant_revoked", "read_grant_revocation_refused"]);

    /** The UUID namespace the answers of this service are derived in. */
    private static readonly NAMESPACE = "6f1d2c4e-8b3a-4c57-9e21-0a7d5b9c3e18";

    public constructor(
        private readonly prisma: PrismaService,
        private readonly outbox: EventOutbox,
    ) {}

    /**
     * A name-based (version 5) UUID derived from an order.
     *
     * @param orderUuid - The `uuid` of the order message.
     * @param purpose - What the identifier is for: the answer, the grant it issues, or the notice that its answer could not be delivered.
     * @returns The same UUID for the same order and purpose, every time.
     */
    public static uuidOf(orderUuid: string, purpose: "answer" | "grant" | "undeliverable"): string {
        const namespace = Buffer.from(OrderAnswers.NAMESPACE.replaceAll("-", ""), "hex");
        const bytes = createHash("sha1").update(namespace).update(`${purpose}:${orderUuid.toLowerCase()}`).digest().subarray(0, 16);

        bytes[6] = (bytes[6]! & 0x0f) | 0x50;
        bytes[8] = (bytes[8]! & 0x3f) | 0x80;

        const hex = bytes.toString("hex");

        return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }

    /**
     * Who asked, as every answer carries it.
     *
     * @param details - The job of the order.
     * @returns The request and the requester.
     */
    public static originOf(details: OrderOriginDetails): OrderOriginBody {
        return { request: { uuid: details.request.uuid, reference: details.request.reference }, requester: details.requester };
    }

    /**
     * Whether the order has been answered already.
     *
     * @param orderUuid - The `uuid` of the order message.
     * @returns Whether its answer was written.
     */
    public async answered(orderUuid: string): Promise<boolean> {
        const found = await activeClient(this.prisma).orderAnswer.count({ where: { orderUuid } });

        return found > 0;
    }

    /**
     * Keeps that an order was answered, in the transaction open when there is
     * one. Keeping it twice changes nothing.
     *
     * @param orderUuid - The `uuid` of the order message.
     * @param name - The name of the answer.
     */
    public static async remember(orderUuid: string, name: string): Promise<void> {
        await activeClient().orderAnswer.createMany({ data: [{ orderUuid, answerUuid: OrderAnswers.uuidOf(orderUuid, "answer"), name }], skipDuplicates: true });
    }

    /**
     * Whether an answer fits in one message, `EVENT_MAX_BYTES` at most.
     *
     * @param event - The answer.
     * @returns Whether it can be written.
     */
    public fits(event: FileManagerEvent): boolean {
        return this.outbox.fits(event);
    }

    /**
     * Writes the answer to an order, in the transaction open when there is one.
     * What it echoes of the order has any NUL character or broken UTF-16
     * replaced, so that the answer to an order refused for carrying one can
     * still be stored and sent.
     *
     * @param orderUuid - The `uuid` of the order message.
     * @param event - The answer.
     * @returns Resolves once it is in the outbox.
     */
    public async answer(orderUuid: string, event: FileManagerEvent): Promise<void> {
        await runTransaction(async () => {
            await this.outbox.record([{ ...StorableText.cleaned(event), uuid: OrderAnswers.uuidOf(orderUuid, "answer"), answer: !OrderAnswers.UNAWAITED.has(event.name) }]);
            await OrderAnswers.remember(orderUuid, event.name);
        });
    }
}
