import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHash } from "node:crypto";
import { PrismaService } from "../../database/prisma.service";
import { activeClient } from "../../database/transaction-context";
import { EventOutbox } from "../events/event-outbox";
import type { FileManagerEvent, OrderOriginBody } from "../../types/events/event.types";
import type { OrderJobDetails } from "../../types/queue/process-details.types";

/**
 * The answer to an order: one event, `read_grant_issued`, `read_grant_refused`,
 * `attachment_stored`, `attachment_refused`, `attachment_read` or
 * `attachment_read_refused`, written once per order however often its job runs.
 *
 * The `uuid` of the answer is derived from the `uuid` of the order, so the
 * outbox itself refuses a second answer, and a job that runs again after its
 * answer was saved finds it there and stops.
 */
@Injectable()
export class OrderAnswers {
    /** The UUID namespace the answers of this service are derived in. */
    private static readonly NAMESPACE = "6f1d2c4e-8b3a-4c57-9e21-0a7d5b9c3e18";

    public constructor(
        private readonly config: ConfigService,
        private readonly prisma: PrismaService,
        private readonly outbox: EventOutbox,
    ) {}

    /**
     * A name-based (version 5) UUID derived from an order.
     *
     * @param orderUuid - The `uuid` of the order message.
     * @param purpose - What the identifier is for: the answer, or the grant it issues.
     * @returns The same UUID for the same order and purpose, every time.
     */
    public static uuidOf(orderUuid: string, purpose: "answer" | "grant"): string {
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
    public static originOf(details: OrderJobDetails): OrderOriginBody {
        return { request: { uuid: details.request.uuid, reference: details.request.reference }, requester: details.requester };
    }

    /**
     * Whether the order has been answered already.
     *
     * @param orderUuid - The `uuid` of the order message.
     * @returns Whether its answer is in the outbox.
     */
    public async answered(orderUuid: string): Promise<boolean> {
        const found = await activeClient(this.prisma).resilientMqOutboxEvent.count({
            where: { namespace: this.config.getOrThrow<string>("EVENT_NAMESPACE"), messageId: OrderAnswers.uuidOf(orderUuid, "answer") },
        });

        return found > 0;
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
     *
     * @param orderUuid - The `uuid` of the order message.
     * @param event - The answer.
     * @returns Resolves once it is in the outbox.
     */
    public async answer(orderUuid: string, event: FileManagerEvent): Promise<void> {
        await this.outbox.record([{ ...event, uuid: OrderAnswers.uuidOf(orderUuid, "answer") }]);
    }
}
