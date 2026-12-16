import { activeClient } from "./transaction-context";
import type { DatabaseClient } from "../types/database/transaction-context.types";

/**
 * The clock of the database, which every replica shares. Decisions that two
 * replicas could take apart (when something expires, when a job is due) are
 * taken against it, never against the clock of the host, which can drift.
 */
export default class DatabaseClock {
    /**
     * The time now, by the database.
     *
     * Raw SQL for correctness: only the database can tell its own clock.
     *
     * @param client - The client to ask; the one of the transaction in progress when omitted.
     * @returns The time.
     */
    public static async now(client: DatabaseClient = activeClient()): Promise<Date> {
        const [row] = await client.$queryRaw<{ now: Date }[]>`SELECT now() AS "now"`;

        return row!.now;
    }

    /**
     * The instant now, by the database, as it moves within a transaction
     * (`clock_timestamp()`, not the start of the transaction): facts written one
     * after the other in one transaction keep their order.
     *
     * Raw SQL for correctness: only the database can tell its own clock.
     *
     * @param client - The client to ask; the one of the transaction in progress when omitted.
     * @returns The instant.
     */
    public static async instant(client: DatabaseClient = activeClient()): Promise<Date> {
        const [row] = await client.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS "now"`;

        return row!.now;
    }

    /**
     * A time some milliseconds after now, by the database.
     *
     * @param milliseconds - How long after now.
     * @param client - The client to ask; the one of the transaction in progress when omitted.
     * @returns The time.
     */
    public static async after(milliseconds: number, client: DatabaseClient = activeClient()): Promise<Date> {
        return new Date((await DatabaseClock.now(client)).getTime() + milliseconds);
    }
}
