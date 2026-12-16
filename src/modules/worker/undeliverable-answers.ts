import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../../database/prisma.service";
import { EventOutbox } from "../events/event-outbox";
import { OrderAnswers } from "../orders/order-answers";

/** How many answers are looked at in one pass. */
const BATCH = 100;

/** How many attempts past the threshold an answer is still looked at; the pass runs every minute and an answer is tried again every `OUTBOX_ORDER_RETRY_MS`, so each one is seen. */
const WINDOW = 10;

/**
 * Raises `notification_generated` for every answer to an order that the
 * broker has returned `OUTBOX_ANSWER_ALERT_ATTEMPTS` times or more because no
 * queue takes it: the requester is waiting for an answer that cannot reach it,
 * which somebody has to look at. The answer itself stays in the outbox and is
 * tried again; the notice is written once per answer, its `uuid` derived from
 * the answer's.
 */
@Injectable()
export class UndeliverableAnswers {
    public constructor(
        private readonly config: ConfigService,
        private readonly prisma: PrismaService,
        private readonly outbox: EventOutbox,
    ) {}

    /**
     * Raises the notices still owed.
     *
     * @returns How many answers were looked at.
     */
    public async raise(): Promise<number> {
        const namespace = this.config.getOrThrow<string>("EVENT_NAMESPACE");
        const stuck = await this.prisma.resilientMqOutboxEvent.findMany({
            where: {
                namespace,
                status: { not: "PUBLISHED" },
                attempt: { gte: this.config.getOrThrow<number>("OUTBOX_ANSWER_ALERT_ATTEMPTS"), lt: this.config.getOrThrow<number>("OUTBOX_ANSWER_ALERT_ATTEMPTS") + WINDOW },
                propertiesJson: { path: ["headers", EventOutbox.ANSWER_HEADER], equals: "true" },
            },
            select: { messageId: true, type: true, attempt: true, errorMessage: true },
            orderBy: { createdAt: "asc" },
            take: BATCH,
        });

        if (stuck.length === 0) return 0;

        await this.outbox.record(stuck.map((row) => ({
            uuid: OrderAnswers.uuidOf(row.messageId, "undeliverable"),
            name: "notification_generated" as const,
            body: {
                notification: {
                    kind: "order_answer_undeliverable",
                    severity: "error" as const,
                    details_version: 1,
                    details: { answer_uuid: row.messageId, answer_type: row.type, attempts: row.attempt, error: (row.errorMessage ?? "").slice(0, 300) },
                },
            },
        })), new Date(), { skipDuplicates: true });

        return stuck.length;
    }
}
