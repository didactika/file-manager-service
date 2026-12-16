import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaService } from "../../src/database/prisma.service";
import { EventOutbox } from "../../src/modules/events/event-outbox";
import { runTransaction } from "../../src/database/transaction-context";
import { createTestApplication, outboxEvents, resetDatabase } from "../support/test-application";

describe("the instant of every fact", () => {
    let app: NestFastifyApplication;

    beforeAll(async () => {
        app = await createTestApplication();
    });

    afterAll(async () => {
        await app.close();
    });

    beforeEach(async () => {
        await resetDatabase(app);
    });

    it("stamps fired_at with the database clock, whatever the clock of the replica that writes, and keeps the order of the facts of one transaction", async () => {
        const reference = { file: { uuid: "0d0f4a8e-3c55-4a43-9d57-6f6a1b2c3d4e", library: { provider: "local", external_id: "media" } } };

        vi.useFakeTimers({ now: new Date("2001-01-01T00:00:00.000Z"), toFake: ["Date"] });

        try {
            await runTransaction(async () => {
                await app.get(EventOutbox).record([{ name: "file_deleted", body: reference }]);
                await app.get(EventOutbox).record([{ name: "file_deleted", body: reference }]);
            });
        } finally {
            vi.useRealTimers();
        }

        const [first, second] = (await outboxEvents(app)).map((event) => new Date(String(event.payload.fired_at))).sort((one, other) => one.getTime() - other.getTime());
        const [row] = await app.get(PrismaService).$queryRaw<{ now: Date }[]>`SELECT now() AS "now"`;

        expect(first!.getUTCFullYear()).toBeGreaterThan(2001);
        expect(Math.abs(row!.now.getTime() - first!.getTime())).toBeLessThan(60_000);
        expect(second!.getTime()).toBeGreaterThan(first!.getTime());
    });
});
