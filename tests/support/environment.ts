import path from "node:path";

const directory = process.env.TEST_DIRECTORY ?? "";

/**
 * The environment of the test process: the database of this run, a local
 * library root, the keys file written by the tests and every provider turned on.
 */
Object.assign(process.env, {
    SERVICE_ENVIRONMENT: "test",
    SERVICE_LOG_LEVEL: process.env.SERVICE_LOG_LEVEL ?? "NONE",
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    PUBLIC_BASE_URL: "http://files.test",
    AUTH_KEYS_FILE: path.join(directory, "keys.json"),
    AUTH_KEYS_RELOAD_SECONDS: "1",
    SECRET_MASTER_KEY_FILE: process.env.TEST_MASTER_KEY_FILE,
    SECRETS_DIR: path.join(directory, "secrets"),
    LOCAL_STORAGE_ROOT: path.join(directory, "local"),
    ALLOW_PRIVATE_NETWORKS: "true",
    PROVIDER_MAX_ATTEMPTS: "2",
    PROVIDER_TIMEOUT_MS: "10000",
    RATE_LIMIT_PER_MINUTE: "100000",
    WORKER_POLL_MIN_MS: "50",
    WORKER_POLL_MAX_MS: "200",
});
