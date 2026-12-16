import type { ConsumeClaimRequest, ConsumeClaimResult, ConsumerEventStore, ConsumeTransitionRequest, EventConsumeStatus, EventMessage, EventPublishStatus } from "@resilientmq/core";
import StorableText from "../../shared/utils/storable-text.utils";

/**
 * The inbox of the subscriber, which keeps a copy of every order it takes
 * that the database can always store.
 *
 * The connector writes the message to `jsonb` before any handler runs, and
 * PostgreSQL refuses NUL characters and broken UTF-16 there: such an order
 * would fail its claim, go back
 * to the queue and come again, for ever, never answered and never sent to the
 * dead-letter queue. The copy the inbox keeps has those characters replaced, in
 * every call, so that the same message always has the same identity; the
 * handler still reads the order as it came, refuses it and answers it.
 */
export class StorableInbox implements ConsumerEventStore {
    /**
     * @param inner - The inbox of the connector.
     */
    public constructor(private readonly inner: ConsumerEventStore) {}

    /** @inheritdoc */
    public async saveEvent(event: EventMessage): Promise<void> {
        await this.inner.saveEvent(StorableInbox.recordOf(event));
    }

    /** @inheritdoc */
    public async updateEventStatus(event: EventMessage, status: EventConsumeStatus | EventPublishStatus): Promise<void> {
        await this.inner.updateEventStatus(StorableInbox.recordOf(event), status);
    }

    /** @inheritdoc */
    public async getEvent(event: EventMessage): Promise<EventMessage | null> {
        return await this.inner.getEvent(StorableInbox.recordOf(event));
    }

    /** @inheritdoc */
    public async deleteEvent(event: EventMessage): Promise<void> {
        await this.inner.deleteEvent(StorableInbox.recordOf(event));
    }

    /** @inheritdoc */
    public async claimConsumeEvent(request: ConsumeClaimRequest): Promise<ConsumeClaimResult> {
        return await this.inner.claimConsumeEvent({ ...request, event: StorableInbox.recordOf(request.event) });
    }

    /** @inheritdoc */
    public async transitionConsumeEvent(request: ConsumeTransitionRequest): Promise<boolean> {
        const error = request.error && !StorableText.within(request.error.message) ? new Error(StorableText.cleaned(request.error.message)) : request.error;

        return await this.inner.transitionConsumeEvent({ ...request, event: StorableInbox.recordOf(request.event), ...(error ? { error } : {}) });
    }

    /**
     * The message as the inbox keeps it: its identity, type, routing key,
     * properties and payload without NUL characters nor broken UTF-16.
     *
     * @param event - The message as it came.
     * @returns The message to keep.
     */
    public static recordOf(event: EventMessage): EventMessage {
        return !StorableText.within([event.messageId, event.type, event.routingKey, event.payload, event.properties])
            ? { ...event, messageId: StorableText.cleaned(event.messageId), type: StorableText.cleaned(event.type), routingKey: StorableText.cleaned(event.routingKey), payload: StorableText.cleaned(event.payload), properties: StorableText.cleaned(event.properties) }
            : event;
    }
}
