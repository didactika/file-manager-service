import type { DistributedPublisherEventStore, EventMessage, PublishTransitionRequest } from "@resilientmq/core";
import { EventOutbox } from "./event-outbox";
import type { OutboxSettlementOptions } from "../../types/events/outbox-settlement.types";

/** What the messaging library says of a message that no queue is bound to. */
const UNROUTABLE = /returned as unroutable/;

/**
 * Settles the messages the broker returns for having no queue bound to their
 * routing key. The messaging library publishes every message as mandatory and
 * reports such a return as a failure it tries again every few seconds, for
 * ever, ahead of the messages that were never tried: a fact nobody listens to
 * would hold the whole outbox back.
 *
 * A fact of the service (`<namespace>.<name>`) is published whether or not
 * anybody listens, so one that comes back is settled as published. An answer
 * to an order is different, although it is a message of the service too: the
 * requester waits for it. So is an order to another service. Both stay in the
 * outbox and are tried again every `orderRetryMs`; an answer is told apart by
 * the header its writer marks it with, never by its name, and the worker
 * raises `notification_generated` for one that keeps coming back.
 */
export class OutboxSettlement {
    /**
     * The store, settling what the broker returns.
     *
     * @param store - The outbox store of the connector.
     * @param options - The namespace of the service and the wait of its orders.
     * @returns A store that behaves as `store` in everything else.
     */
    public static over<T extends DistributedPublisherEventStore>(store: T, options: OutboxSettlementOptions): T {
        const settled = Object.create(store) as T;

        settled.releasePublishEvent = async (request: PublishTransitionRequest): Promise<boolean> => {
            if (!request.error || !UNROUTABLE.test(request.error.message)) return await store.releasePublishEvent(request);

            if (OutboxSettlement.isFact(request.event, options.namespace)) {
                const { error: _error, nextAttemptAt: _nextAttemptAt, ...published } = request;

                return await store.completePublishedEvent(published);
            }

            return await store.releasePublishEvent({ ...request, nextAttemptAt: request.now + options.orderRetryMs });
        };

        return settled;
    }

    /**
     * Whether a message is a fact nobody has to take: a message of the service
     * that is not an answer to an order.
     *
     * @param event - The message.
     * @param namespace - The namespace of the service.
     * @returns `true` for `<namespace>.<name>` without the mark of an answer.
     */
    private static isFact(event: EventMessage, namespace: string): boolean {
        const answer = event.properties?.headers?.[EventOutbox.ANSWER_HEADER] === "true";

        return !answer && typeof event.type === "string" && event.type.startsWith(`${namespace}.`);
    }
}
