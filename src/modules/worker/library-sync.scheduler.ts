import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../../database/prisma.service";
import { LibrariesService } from "../libraries/libraries.service";
import { ProviderRegistry } from "../providers/core/provider-registry";

/** Who asks for the synchronisations the service starts on its own. */
export const SCHEDULER_SUBJECT = "scheduler";

/** How many due libraries one pass starts at most; the next pass starts the rest. */
const PASS_LIMIT = 500;

/** How often the scheduler looks for due libraries, whatever the number of replicas, in seconds. */
const EVERY_SECONDS = 60;

/**
 * Starts a synchronisation of every library whose provider lists its files
 * once every `LIBRARY_SYNC_INTERVAL_MINUTES`, so that what is changed or
 * deleted at the provider by hand reaches the service without anyone asking.
 * `0` turns it off.
 *
 * A library is due when none of its synchronisations is queued or running and
 * the last one was asked for at least an interval ago, whoever asked for it,
 * by the database clock. The due libraries are found by an index on the time
 * of their last synchronisation, once a minute by one replica only, and each
 * is started with its row locked, so two workers never start the same
 * synchronisation twice.
 */
@Injectable()
export class LibrarySyncScheduler {
    private readonly logger = new Logger(LibrarySyncScheduler.name);

    private readonly intervalMinutes: number;

    public constructor(
        config: ConfigService,
        private readonly prisma: PrismaService,
        private readonly providers: ProviderRegistry,
        private readonly libraries: LibrariesService,
    ) {
        this.intervalMinutes = config.getOrThrow<number>("LIBRARY_SYNC_INTERVAL_MINUTES");
    }

    /** Whether the service synchronises its libraries on its own. */
    public get enabled(): boolean {
        return this.intervalMinutes > 0;
    }

    /**
     * Starts the due synchronisations if no replica did it in the last minute.
     *
     * Raw SQL for correctness: one conditional statement, judged by the
     * database clock, lets one replica a minute through.
     *
     * @returns How many were started.
     */
    public async startDueOncePerMinute(): Promise<number> {
        const claimed = await this.prisma.$queryRaw<{ name: string }[]>`
            INSERT INTO "operations"."scheduled_run" ("name", "last_run_at") VALUES ('library_sync', now())
            ON CONFLICT ("name") DO UPDATE SET "last_run_at" = now()
            WHERE "scheduled_run"."last_run_at" <= now() - make_interval(secs => ${EVERY_SECONDS}::int)
            RETURNING "name"`;

        return claimed.length > 0 ? await this.startDue() : 0;
    }

    /**
     * Starts the synchronisations that are due.
     *
     * Raw SQL for efficiency and correctness: the due libraries are read by
     * the index on their provider and the time of their last synchronisation,
     * compared with the database clock.
     *
     * @returns How many were started.
     */
    public async startDue(): Promise<number> {
        if (!this.enabled) return 0;

        const listing = this.providers.all().filter((provider) => provider.can("listing")).map((provider) => provider.name);

        if (listing.length === 0) return 0;

        const due = await this.prisma.$queryRaw<{ id: bigint }[]>`
            SELECT "id" FROM "file_manager"."library"
            WHERE "provider" = ANY(${listing}::text[])
              AND ("last_sync_at" IS NULL OR "last_sync_at" <= now() - make_interval(mins => ${this.intervalMinutes}::int))
            ORDER BY "last_sync_at" ASC NULLS FIRST
            LIMIT ${PASS_LIMIT}`;
        let started = 0;

        for (const library of due) {
            const result = await this.libraries.startSynchronisation(library.id, SCHEDULER_SUBJECT, this.intervalMinutes);

            if (result?.created) started++;
        }

        if (started > 0) this.logger.log(`Started ${started} scheduled library synchronisation(s)`);

        return started;
    }
}
