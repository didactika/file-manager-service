import type { ProviderObjectDetails } from "../queue/process-details.types";

/** A queued job that removes at a provider something no file owns, as it was queued: what cancels it needs both. */
export interface ScheduledCleanup {
    /** The id of its row in the queue. */
    readonly id: number;
    readonly details: ProviderObjectDetails;
}
