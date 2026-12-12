import { defineConfig } from "vitest/config";
import swc from "unplugin-swc";

export default defineConfig({
    /** Emits the decorator metadata required by Nest. */
    plugins: [swc.vite({ module: { type: "es6" } })],
    test: {
        include: ["tests/**/*.spec.ts"],
        globalSetup: ["tests/helpers/test-global-setup.ts"],
        /** Prevents concurrent truncation of the shared test database. */
        fileParallelism: false,
        hookTimeout: 120_000,
        testTimeout: 30_000,
        coverage: {
            provider: "v8",
            include: ["src/**/*.ts"],
            reporter: ["text", "lcov"],
        },
    },
});
