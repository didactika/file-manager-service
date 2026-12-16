import { z } from "zod";
import EnvironmentValues from "./environment-values";
import OrderRequesterLibraries from "./order-requester-libraries";
import type { EnvironmentSection } from "../../types/config/environment-section.types";

/**
 * The background worker: how often it looks for work, how many times a job is
 * tried, how many jobs run at once and for how long, how long data is kept,
 * which libraries each service that sends orders may reach, and the keys file
 * a batch is checked against again when it runs.
 */
export const WorkerEnvironmentSchema: EnvironmentSection = {
    shape: {
        WORKER_POLL_MIN_MS: EnvironmentValues.integer(500, 50),
        WORKER_POLL_MAX_MS: EnvironmentValues.integer(5000, 100),
        WORKER_MAX_ATTEMPTS: EnvironmentValues.integer(10, 1, 50),
        WORKER_CONCURRENCY: EnvironmentValues.integer(8, 1, 256),
        RETENTION_INTERVAL_MS: EnvironmentValues.integer(3_600_000, 1000),
        LIBRARY_SYNC_INTERVAL_MINUTES: EnvironmentValues.integer(0, 0, 10_080),
        LIBRARY_SYNC_MAX_DELETE_PERCENT: EnvironmentValues.integer(20, 0, 100),
        LIBRARY_SYNC_MAX_CONFIRMATIONS: EnvironmentValues.integer(1000, 0, 1_000_000),
        JOB_MAX_RUNTIME_MS: EnvironmentValues.integer(15 * 60_000, 1000),
        ORDER_REQUESTER_LIBRARIES: z.string().default(""),
        ORDER_PENDING_RETRY_MS: EnvironmentValues.integer(30_000, 100),
        OUTBOX_ANSWER_ALERT_ATTEMPTS: EnvironmentValues.integer(10, 1, 1000),
        AUTH_KEYS_FILE: z.string().min(1).optional(),
        AUTH_KEYS_RELOAD_SECONDS: EnvironmentValues.integer(30, 1),
        RETENTION_FINISHED_JOB_DAYS: EnvironmentValues.integer(7, 1),
        RETENTION_FAILED_JOB_DAYS: EnvironmentValues.integer(30, 1),
        RETENTION_PROVIDER_CALL_DAYS: EnvironmentValues.integer(30, 1),
        RETENTION_AUDIT_DAYS: EnvironmentValues.integer(365, 1),
        RETENTION_MESSAGE_DAYS: EnvironmentValues.integer(7, 1),
        RETENTION_METRIC_DAYS: EnvironmentValues.integer(30, 1),
        RETENTION_TASK_DAYS: EnvironmentValues.integer(30, 1),
        RETENTION_GRANT_DAYS: EnvironmentValues.integer(7, 1),
    },
    check: (values) => OrderRequesterLibraries.problems(String(values.ORDER_REQUESTER_LIBRARIES ?? "")),
};
