import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import DatabaseClock from "../../database/database-clock";
import { activeClient } from "../../database/transaction-context";
import { MessageSigner } from "./security/message-signer";
import type { OutboxEntry } from "../../types/events/event.types";

/**
 * Writes the facts of the service to the outbox, in the same transaction as the
 * change they tell about: a fact is published if and only if its change was
 * saved. The `publisher` process sends them to the broker.
 *
 * The type of a message is `<EVENT_NAMESPACE>.<name>` and is also its routing
 * key. The body is the envelope (`uuid`, `fired_at`) followed by the domain
 * objects. Nothing is written when `EVENTS_ENABLED` is false: the service then
 * works with its API alone.
 */
@Injectable()
export class EventOutbox {
    /** The header that marks an answer to an order, which the publisher must not settle while nobody takes it. */
    public static readonly ANSWER_HEADER = "x-file-manager-answer";

    private readonly logger = new Logger(EventOutbox.name);

    public constructor(
        private readonly config: ConfigService,
        private readonly signer: MessageSigner,
    ) {}

    /**
     * Records facts.
     *
     * A fact that names its own `uuid` is written with it, and a second one
     * with the same `uuid` is refused by the outbox: that is how an answer to
     * an order is written once.
     *
     * @param events - The facts, with their name and their domain objects.
     * @param firedAt - When they happened; now by the database clock when omitted, which every replica shares, so that consumers comparing `fired_at` see the facts of one file in the order they happened whichever replica wrote them.
     * @param options - `skipDuplicates` writes nothing for a fact whose `uuid` is already in the outbox, instead of failing.
     * @returns Resolves once they are in the outbox.
     */
    public async record(events: readonly OutboxEntry[], firedAt?: Date, options: { skipDuplicates?: boolean } = {}): Promise<void> {
        if (events.length === 0 || !this.config.getOrThrow<boolean>("EVENTS_ENABLED")) return;

        const at = firedAt ?? await DatabaseClock.instant();

        const namespace = this.config.getOrThrow<string>("EVENT_NAMESPACE");
        const limit = this.config.getOrThrow<number>("EVENT_MAX_BYTES");
        const rows: Prisma.ResilientMqOutboxEventCreateManyInput[] = events.map((event) => {
            const uuid = event.uuid ?? randomUUID();
            const type = `${namespace}.${event.name}`;
            const payload = EventOutbox.payloadOf(event, uuid, at);
            const size = Buffer.byteLength(JSON.stringify(payload));

            if (size > limit) throw new Error(`The event ${type} takes ${size} bytes, over EVENT_MAX_BYTES (${limit})`);

            return {
                namespace,
                messageId: uuid,
                type,
                routingKey: type,
                status: "PENDING_PUBLICATION",
                propertiesJson: {
                    type,
                    messageId: uuid,
                    timestamp: at.getTime(),
                    deliveryMode: 2,
                    contentType: "application/json",
                    headers: { type, content_type: "application/json", ...(event.answer ? { [EventOutbox.ANSWER_HEADER]: "true" } : {}), ...this.signer.headersFor({ type, messageId: uuid, payload }) },
                },
                payloadJson: payload as Prisma.InputJsonValue,
            };
        });

        await activeClient().resilientMqOutboxEvent.createMany({ data: rows, ...(options.skipDuplicates ? { skipDuplicates: true } : {}) });
        this.logger.debug(`Recorded ${rows.length} events`);
    }

    /**
     * Whether a fact fits in one message: its body, with the envelope, takes
     * at most `EVENT_MAX_BYTES`. Lets whoever answers with content it does not
     * control say so instead of failing to record the answer.
     *
     * @param event - The fact.
     * @returns Whether {@link record} would take it.
     */
    public fits(event: OutboxEntry): boolean {
        const payload = EventOutbox.payloadOf(event, event.uuid ?? randomUUID(), new Date());

        return Buffer.byteLength(JSON.stringify(payload)) <= this.config.getOrThrow<number>("EVENT_MAX_BYTES");
    }

    private static payloadOf(event: OutboxEntry, uuid: string, firedAt: Date): Record<string, unknown> {
        return { uuid, fired_at: firedAt.toISOString(), ...event.body };
    }
}
