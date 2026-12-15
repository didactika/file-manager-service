import "reflect-metadata";
import RuntimeContext from "./runtime/runtime-context";
import { OrderSubscriberService } from "./modules/orders/order-subscriber.service";

/**
 * `subscriber`: takes the orders `issue_read_grant`, `store_attachment` and
 * `read_attachment` from the bus and queues one job per order for the worker.
 * Not needed when no service sends orders.
 *
 * @returns Resolves once the subscriber has stopped.
 */
async function bootstrap(): Promise<void> {
    const context = await RuntimeContext.create("subscriber");

    await context.get(OrderSubscriberService).start();
    await RuntimeContext.stopOn(["SIGINT", "SIGTERM"], async () => await context.close());
}

RuntimeContext.run("Subscriber", bootstrap);
