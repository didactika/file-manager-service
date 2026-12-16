import type { Identity } from "../../types/auth/identity.types";
import type { OrderName } from "../../types/orders/order.types";
import type { OrderJobDetails } from "../../types/queue/process-details.types";

/** The scopes each order needs, and no other. */
const SCOPES: Record<OrderName, readonly string[]> = {
    issue_read_grant: ["files:read", "grants:create"],
    store_attachment: ["files:read", "attachments:write"],
    read_attachment: ["files:read"],
    revoke_read_grant: ["files:read", "grants:create"],
};

/**
 * Who acts when the service runs an order taken from the bus.
 *
 * The order was signed by a trusted key when `EVENT_SIGNATURE_CHECK` asks
 * for it, which a deployed subscriber requires unless told otherwise. Its
 * identity holds only the scopes its own order needs, and reaches only the
 * libraries `ORDER_REQUESTER_LIBRARIES` gives its requester (see
 * {@link OrderAccess}). Its subject names the key that signed it, or the
 * requester when it was not signed, so that the audit log tells who asked.
 */
export default class OrderIdentity {
    /**
     * The identity of an order.
     *
     * @param details - The job of the order.
     * @param order - Which order it is.
     * @param libraries - The libraries its requester reaches.
     * @returns The identity, `order:<signer>` or `order:<requester>`.
     */
    public static of(details: Pick<OrderJobDetails, "requester" | "signer">, order: OrderName, libraries: "*" | ReadonlySet<string>): Identity {
        return {
            subject: `order:${details.signer ?? details.requester}`,
            method: "order",
            scopes: new Set(SCOPES[order]),
            libraries,
        };
    }
}
