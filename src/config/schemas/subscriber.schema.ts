import { z } from "zod";
import EnvironmentValues from "./environment-values";
import type { EnvironmentSection } from "../../types/config/environment-section.types";

/**
 * The queue the subscriber reads orders from, and how it retries an order that
 * could not be stored.
 *
 * A deployed subscriber (`SERVICE_ENVIRONMENT` or `NODE_ENV` production)
 * refuses to start while `EVENT_SIGNATURE_CHECK` is off: anybody who can
 * publish to the exchange could then order grants. Setting
 * `EVENT_SIGNATURE_CHECK_OFF_ACCEPTED` to true starts it anyway, as a decision
 * written down where it is deployed.
 */
export const SubscriberEnvironmentSchema: EnvironmentSection = {
    shape: {
        ORDER_QUEUE: EnvironmentValues.name("file-manager.orders"),
        ORDER_RETRY_QUEUE: EnvironmentValues.optionalName(),
        ORDER_DEAD_LETTER_QUEUE: EnvironmentValues.optionalName(),
        ORDER_PREFETCH: EnvironmentValues.integer(16, 1, 1000),
        ORDER_MAX_ATTEMPTS: EnvironmentValues.integer(5, 1, 100),
        ORDER_RETRY_DELAY_MS: EnvironmentValues.integer(10_000, 100),
        EVENT_SIGNATURE_CHECK_OFF_ACCEPTED: EnvironmentValues.flag(false),
        NODE_ENV: z.string().optional(),
    },
    check: (values) => {
        const deployed = values.SERVICE_ENVIRONMENT === "production" || values.NODE_ENV === "production";

        if (deployed && values.EVENT_SIGNATURE_CHECK === "off" && values.EVENT_SIGNATURE_CHECK_OFF_ACCEPTED !== true) {
            return ["EVENT_SIGNATURE_CHECK is off in a deployed environment: set it to verify or require with EVENT_TRUSTED_KEYS_FILE, or set EVENT_SIGNATURE_CHECK_OFF_ACCEPTED=true to take unsigned orders on purpose"];
        }

        return [];
    },
};
