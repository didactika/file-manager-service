import EnvironmentValues from "./environment-values";
import type { EnvironmentSection } from "../../types/config/environment-section.types";

/**
 * The background worker: how often it looks for work, how many times a job is
 * tried, how many jobs run at once and how long data is kept.
 */
export const WorkerEnvironmentSchema: EnvironmentSection = {
    shape: {
        WORKER_POLL_MIN_MS: EnvironmentValues.integer(500, 50),
        WORKER_POLL_MAX_MS: EnvironmentValues.integer(5000, 100),
        WORKER_MAX_ATTEMPTS: EnvironmentValues.integer(10, 1, 50),
        WORKER_CONCURRENCY: EnvironmentValues.integer(8, 1, 256),
        UPLOAD_VERIFICATION_MAX_HOURS: EnvironmentValues.integer(48, 1),
        RETENTION_INTERVAL_MS: EnvironmentValues.integer(3_600_000, 1000),
        LIBRARY_SYNC_INTERVAL_MINUTES: EnvironmentValues.integer(0, 0, 10_080),
        LIBRARY_SYNC_MAX_DELETE_PERCENT: EnvironmentValues.integer(20, 0, 100),
        RETENTION_FINISHED_JOB_DAYS: EnvironmentValues.integer(7, 1),
        RETENTION_FAILED_JOB_DAYS: EnvironmentValues.integer(30, 1),
        RETENTION_PROVIDER_CALL_DAYS: EnvironmentValues.integer(30, 1),
        RETENTION_AUDIT_DAYS: EnvironmentValues.integer(365, 1),
        RETENTION_MESSAGE_DAYS: EnvironmentValues.integer(7, 1),
        RETENTION_METRIC_DAYS: EnvironmentValues.integer(30, 1),
        RETENTION_DELETED_RECORD_DAYS: EnvironmentValues.integer(30, 1),
        RETENTION_TASK_DAYS: EnvironmentValues.integer(30, 1),
        RETENTION_GRANT_DAYS: EnvironmentValues.integer(7, 1),
    },
};
