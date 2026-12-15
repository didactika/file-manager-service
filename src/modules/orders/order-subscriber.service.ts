import { Injectable, Logger, type OnApplicationShutdown } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ProcessType } from "@prisma/client";
import { IgnoredEventError, ResilientConsumer, type EventMessage, type EventProcessConfig } from "@resilientmq/core";
import type { z } from "zod";
import { EventStores } from "../events/event-stores";
import ResilientMqLoggingAdapter from "../events/resilient-mq-logging.adapter";
import { MessageGuard } from "../events/security/message-guard";
import { ProcessQueueService } from "../queue/process-queue.service";
import { OrderAnswers } from "./order-answers";
import { IssueReadGrantOrderSchema, ReadAttachmentOrderSchema, StoreAttachmentAddressSchema, StoreAttachmentOrderSchema } from "../../types/orders/order.schemas";
import type { IssueReadGrantOrder, ReadAttachmentOrder, StoreAttachmentOrder } from "../../types/orders/order.types";
import type { OrderJobDetails } from "../../types/queue/process-details.types";

/** The orders the service takes, by name; the type of each is `<EVENT_NAMESPACE>.<name>`. */
export const ORDER_NAMES = ["issue_read_grant", "store_attachment", "read_attachment"] as const;

/** The priority of the job of an order: before the background work, since a service waits for its answer. */
const ORDER_PRIORITY = 50;

/**
 * Reads the orders `issue_read_grant`, `store_attachment` and
 * `read_attachment` from `ORDER_QUEUE`, bound to `EVENT_EXCHANGE` with one
 * exact routing key per order.
 *
 * Every order is checked by the {@link MessageGuard}, validated against its
 * schema, stored through the inbox, so that a repeated delivery does nothing
 * twice, and turned into one job per order message; the worker does the work
 * and publishes the answer. Nothing here calls a provider.
 *
 * An order that does not validate is acknowledged and logged, never retried:
 * it would fail the same way again. The one exception is a `store_attachment`
 * that names its request, requester, file and attachment but whose attachment
 * does not validate: it is answered at once with `attachment_refused`
 * (`invalid_attachment`), so that the requester learns why. An order whose
 * storage fails goes to `ORDER_RETRY_QUEUE` and, after `ORDER_MAX_ATTEMPTS`,
 * to `ORDER_DEAD_LETTER_QUEUE`; unset, they are `<ORDER_QUEUE>.retry` and
 * `<ORDER_QUEUE>.dead`.
 */
@Injectable()
export class OrderSubscriberService implements OnApplicationShutdown {
    private readonly logger = new Logger(OrderSubscriberService.name);

    private consumer: ResilientConsumer | null = null;

    public constructor(
        private readonly config: ConfigService,
        private readonly stores: EventStores,
        private readonly guard: MessageGuard,
        private readonly queue: ProcessQueueService,
        private readonly answers: OrderAnswers,
    ) {}

    /**
     * Starts consuming.
     *
     * @returns Resolves once the consumer is running.
     */
    public async start(): Promise<void> {
        if (this.consumer) return;

        ResilientMqLoggingAdapter.configure();

        const stores = await this.stores.load();
        const url = new URL(this.config.getOrThrow<string>("RABBITMQ_URL"));
        const namespace = this.config.getOrThrow<string>("EVENT_NAMESPACE");
        const exchange = this.config.getOrThrow<string>("EVENT_EXCHANGE");
        const queue = this.config.getOrThrow<string>("ORDER_QUEUE");
        const consumer = new ResilientConsumer({
            connection: {
                protocol: url.protocol.replace(":", "") as "amqp" | "amqps",
                hostname: url.hostname,
                port: Number(url.port || (url.protocol === "amqps:" ? 5671 : 5672)),
                username: decodeURIComponent(url.username),
                password: decodeURIComponent(url.password),
                vhost: decodeURIComponent(url.pathname.replace(/^\//, "")) || "/",
            },
            consumeQueue: {
                queue,
                options: { durable: true, autoDelete: false },
                exchanges: ORDER_NAMES.map((name) => ({ name: exchange, type: "topic" as const, routingKey: `${namespace}.${name}`, options: { durable: true } })),
            },
            retryQueue: {
                queue: this.config.get<string>("ORDER_RETRY_QUEUE") ?? `${queue}.retry`,
                options: { durable: true },
                ttlMs: this.config.getOrThrow<number>("ORDER_RETRY_DELAY_MS"),
                maxAttempts: this.config.getOrThrow<number>("ORDER_MAX_ATTEMPTS"),
            },
            deadLetterQueue: { queue: this.config.get<string>("ORDER_DEAD_LETTER_QUEUE") ?? `${queue}.dead`, options: { durable: true } },
            prefetch: this.config.getOrThrow<number>("ORDER_PREFETCH"),
            processingTimeoutMs: 60_000,
            shutdownTimeoutMs: 15_000,
            ignoreUnknownEvents: true,
            middleware: [this.guard.middleware({})],
            ...stores.consumerOptions,
            eventsToProcess: this.handlers(namespace),
        });

        await consumer.start();

        this.consumer = consumer;
        this.logger.log(`Taking orders from ${queue} on the exchange ${exchange}`);
    }

    /**
     * Stops consuming, letting the orders in progress finish.
     *
     * @returns Resolves once the consumer has stopped and the metrics are written.
     */
    public async onApplicationShutdown(): Promise<void> {
        const consumer = this.consumer;

        this.consumer = null;

        if (consumer) await consumer.stop();

        await this.stores.flushMetrics();
    }

    /**
     * The handler of each order.
     *
     * @param namespace - The namespace of the orders.
     * @returns One handler per order.
     */
    public handlers(namespace: string): EventProcessConfig[] {
        return [
            {
                type: `${namespace}.issue_read_grant`,
                handler: async (event: EventMessage) => {
                    await this.queueGrant(this.parse(IssueReadGrantOrderSchema, event), event);
                },
            },
            {
                type: `${namespace}.store_attachment`,
                handler: async (event: EventMessage) => {
                    await this.takeAttachment(event);
                },
            },
            {
                type: `${namespace}.read_attachment`,
                handler: async (event: EventMessage) => {
                    await this.queueRead(this.parse(ReadAttachmentOrderSchema, event), event);
                },
            },
        ];
    }

    private async queueGrant(order: IssueReadGrantOrder, event: EventMessage): Promise<void> {
        await this.queue.enqueue(ProcessType.ISSUE_READ_GRANT, {
            ...this.originOf(order, event),
            rendition: order.rendition,
            expiresInSeconds: order.expires_in_seconds ?? null,
            maxUses: order.max_uses ?? null,
        }, { priority: ORDER_PRIORITY });
    }

    private async takeAttachment(event: EventMessage): Promise<void> {
        const parsed = StoreAttachmentOrderSchema.safeParse(event.payload);

        if (parsed.success) {
            await this.queueAttachment(parsed.data, event);

            return;
        }

        const address = StoreAttachmentAddressSchema.safeParse(event.payload);
        const onlyTheAttachment = parsed.error.issues.every((issue) => issue.path[0] === "attachment");

        if (!address.success || !onlyTheAttachment) this.ignore(event, parsed.error);

        const order = address.data;

        if (await this.answers.answered(order.uuid)) return;

        const problem = OrderSubscriberService.describe(parsed.error);

        this.logger.warn(`Refused the order ${event.type ?? "(no type)"} ${event.messageId}: ${problem}`);
        await this.answers.answer(order.uuid, {
            name: "attachment_refused",
            body: {
                request: { uuid: order.request.uuid, reference: order.request.reference ?? null },
                requester: order.requester,
                file: { uuid: order.file.uuid },
                attachment: { kind: order.attachment.kind, key: order.attachment.key },
                failure: { reason_code: "invalid_attachment", message: `The attachment is not valid: ${problem}`, retryable: false },
            },
        });
    }

    private async queueAttachment(order: StoreAttachmentOrder, event: EventMessage): Promise<void> {
        await this.queue.enqueue(ProcessType.STORE_ATTACHMENT, {
            ...this.originOf(order, event),
            attachment: {
                kind: order.attachment.kind,
                key: order.attachment.key,
                label: order.attachment.label ?? null,
                language: order.attachment.language ?? null,
                origin: order.attachment.origin,
                media_type: order.attachment.media_type,
                content: order.attachment.content,
                encoding: order.attachment.encoding,
            },
            replace: order.replace,
        }, { priority: ORDER_PRIORITY });
    }

    private async queueRead(order: ReadAttachmentOrder, event: EventMessage): Promise<void> {
        await this.queue.enqueue(ProcessType.READ_ATTACHMENT, { ...this.originOf(order, event), attachment: order.attachment }, { priority: ORDER_PRIORITY });
    }

    private originOf(order: IssueReadGrantOrder | StoreAttachmentOrder | ReadAttachmentOrder, event: EventMessage): OrderJobDetails {
        return {
            orderUuid: order.uuid,
            request: { uuid: order.request.uuid, reference: order.request.reference ?? null },
            requester: order.requester,
            signer: this.guard.signerOf(event)?.name ?? null,
            fileUuid: order.file.uuid,
        };
    }

    private parse<T extends z.ZodType>(schema: T, event: EventMessage): z.infer<T> {
        const parsed = schema.safeParse(event.payload);

        if (parsed.success) return parsed.data;

        this.ignore(event, parsed.error);
    }

    private ignore(event: EventMessage, error: z.ZodError): never {
        const problem = OrderSubscriberService.describe(error);

        this.logger.warn(`Ignored the order ${event.type ?? "(no type)"} ${event.messageId}: ${problem}`);

        throw new IgnoredEventError(`The order does not follow its schema: ${problem}`);
    }

    private static describe(error: z.ZodError): string {
        return error.issues.slice(0, 3).map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`).join("; ");
    }
}
