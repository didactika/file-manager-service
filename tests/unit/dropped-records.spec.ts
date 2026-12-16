import { describe, expect, it } from "vitest";
import { AuditService } from "../../src/modules/audit/audit.service";
import { ProviderCallsService } from "../../src/modules/providers/core/provider-calls.service";
import { testConfig } from "../support/provider-harness";
import type { PrismaService } from "../../src/database/prisma.service";

describe("the records written on a best-effort basis", () => {
    const down = { auditLog: { createMany: async () => await Promise.reject(new Error("the database is down")) }, providerCall: { createMany: async () => await Promise.reject(new Error("the database is down")) } } as unknown as PrismaService;

    it("counts the audit lines it could not write instead of losing them silently", async () => {
        const audit = new AuditService(down);

        audit.record({ subject: "key:example", action: "create_file", target: "local/media", result: "ok" });
        audit.record({ subject: "key:example", action: "delete_file", target: "local/media", result: "ok" });
        await audit.flush();

        expect(audit.dropped).toBe(2);
    });

    it("counts the provider call rows it could not write", async () => {
        const calls = new ProviderCallsService(testConfig(), down);

        await calls.run({ provider: "local", operation: "head_object", library: "media" }, async () => await Promise.resolve("done"));
        await calls.flush();

        expect(calls.dropped).toBe(1);
    });
});
