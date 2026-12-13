import { Module } from "@nestjs/common";
import { EventStores } from "../events/event-stores";
import { EventsModule } from "../events/events.module";
import { QueueModule } from "../queue/queue.module";
import { OrderAnswers } from "./order-answers";
import { OrderSubscriberService } from "./order-subscriber.service";

/**
 * The subscriber runtime: the orders of the service, read from the bus and
 * turned into jobs. It knows nothing of the providers: the worker runs the jobs.
 */
@Module({
    imports: [EventsModule, QueueModule],
    providers: [EventStores, OrderAnswers, OrderSubscriberService],
    exports: [OrderSubscriberService],
})
export class SubscriberModule {}
