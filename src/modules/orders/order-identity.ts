import type { Identity } from "../../types/auth/identity.types";
import type { OrderJobDetails } from "../../types/queue/process-details.types";

/**
 * Who acts when the service runs an order taken from the bus.
 *
 * The bus is the boundary that was checked: the order was signed by a trusted
 * key when `EVENT_SIGNATURE_CHECK` asks for it, and every service bound to the
 * exchange is a service of the platform. So the identity of an order may see
 * every library and holds the scopes of the operations the orders run; its
 * subject names the key that signed it, or the requester when it was not
 * signed, so that the audit log tells who asked.
 */
export default class OrderIdentity {
    /** The scopes the orders need: read the file, issue a grant, write an attachment. */
    public static readonly SCOPES: readonly string[] = ["files:read", "grants:create", "attachments:write"];

    /**
     * The identity of an order.
     *
     * @param details - The job of the order.
     * @returns The identity, `order:<signer>` or `order:<requester>`.
     */
    public static of(details: Pick<OrderJobDetails, "requester" | "signer">): Identity {
        return {
            subject: `order:${details.signer ?? details.requester}`,
            method: "order",
            scopes: new Set(OrderIdentity.SCOPES),
            libraries: "*",
        };
    }
}
