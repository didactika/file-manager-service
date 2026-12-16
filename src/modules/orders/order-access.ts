import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import OrderRequesterLibraries from "../../config/schemas/order-requester-libraries";
import OrderIdentity from "./order-identity";
import type { Identity } from "../../types/auth/identity.types";
import type { OrderName, RequesterLibraries } from "../../types/orders/order.types";
import type { OrderJobDetails } from "../../types/queue/process-details.types";

/**
 * Which libraries the orders of each requester reach, as
 * `ORDER_REQUESTER_LIBRARIES` says: a requester not listed reaches none, so
 * its orders are refused as if the file did not exist. Without the variable
 * every order reaches every library, as it did before the variable existed,
 * and the worker says once that it does.
 */
@Injectable()
export class OrderAccess {
    private readonly logger = new Logger(OrderAccess.name);

    private readonly libraries: RequesterLibraries | null;

    private warned = false;

    public constructor(config: ConfigService) {
        this.libraries = OrderRequesterLibraries.parse(config.get<string>("ORDER_REQUESTER_LIBRARIES") ?? "");
    }

    /**
     * The identity an order runs with.
     *
     * @param details - The job of the order.
     * @param order - Which order it is.
     * @returns The identity.
     */
    public identityOf(details: Pick<OrderJobDetails, "requester" | "signer">, order: OrderName): Identity {
        return OrderIdentity.of(details, order, this.librariesOf(details.requester));
    }

    /**
     * The libraries a requester reaches.
     *
     * @param requester - The `EVENT_NAMESPACE` of the requester.
     * @returns Its libraries.
     */
    private librariesOf(requester: string): "*" | ReadonlySet<string> {
        if (!this.libraries) {
            if (!this.warned) this.logger.warn("ORDER_REQUESTER_LIBRARIES is not set: the orders of every requester reach every library");

            this.warned = true;

            return "*";
        }

        return this.libraries.get(requester) ?? new Set();
    }
}
