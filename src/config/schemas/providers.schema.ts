import { z } from "zod";
import EnvironmentValues from "./environment-values";
import type { EnvironmentSection } from "../../types/config/environment-section.types";

/** Every provider module this version ships. */
export const PROVIDER_NAMES = ["local", "s3", "gcs", "azure-blob", "webdav", "bunny-stream", "bunny-storage"] as const;

/**
 * The provider modules and how they are called: which ones are loaded, how
 * many calls go out at once and how long they may last, how long the grants
 * last, where the content may be copied from, how long a pending upload is
 * waited for, how long the mark of a deleted file lasts and how long what the
 * providers told is trusted.
 */
export const ProvidersEnvironmentSchema: EnvironmentSection = {
    shape: {
        PROVIDERS: EnvironmentValues.list([...PROVIDER_NAMES]).pipe(z.array(z.enum(PROVIDER_NAMES)).min(1)),
        PROVIDER_MAX_CONCURRENCY: EnvironmentValues.integer(8, 1, 256),
        PROVIDER_TIMEOUT_MS: EnvironmentValues.integer(30_000, 100),
        PROVIDER_IDLE_TIMEOUT_MS: EnvironmentValues.integer(120_000, 1000),
        PROVIDER_MAX_ATTEMPTS: EnvironmentValues.integer(4, 1, 20),
        LOCAL_STORAGE_ROOT: z.string().min(1).default("./data"),
        UPLOAD_GRANT_SECONDS: EnvironmentValues.integer(3600, 60, 7 * 24 * 3600),
        READ_GRANT_MAX_SECONDS: EnvironmentValues.integer(24 * 3600, 60, 30 * 24 * 3600),
        READ_URL_SECONDS: EnvironmentValues.integer(300, 30, 7 * 24 * 3600),
        PROXY_UPLOAD_MAX_BYTES: EnvironmentValues.integer(5 * 1024 ** 3, 1024),
        UPLOAD_VERIFICATION_INTERVAL_MS: EnvironmentValues.integer(5000, 500),
        UPLOAD_VERIFICATION_MAX_HOURS: EnvironmentValues.integer(48, 1),
        RETENTION_DELETED_RECORD_DAYS: EnvironmentValues.integer(30, 1),
        RENDITIONS_CACHE_SECONDS: EnvironmentValues.integer(300, 0, 7 * 24 * 3600),
        LIBRARY_CACHE_SECONDS: EnvironmentValues.integer(30, 0, 3600),
        SOURCE_URL_ALLOWED_HOSTS: EnvironmentValues.list(),
        ALLOW_PRIVATE_NETWORKS: EnvironmentValues.flag(false),
    },
};
