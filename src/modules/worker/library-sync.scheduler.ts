import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import { activeClient, runTransaction } from "../../database/transaction-context";
import { ProviderRegistry } from "../providers/core/provider-registry";
import { TasksService } from "../tasks/tasks.service";

/** Who asks for the synchronisations the service starts on its own. */
export const SCHEDULER_SUBJECT = "scheduler";

/**
 * Starts a synchronisation of every library whose provider lists its files
 * once every `LIBRARY_SYNC_INTERVAL_MINUTES`, so that what is changed or
 * deleted at the provider by hand reaches the service without anyone asking.
 * `0` turns it off.
 *
 * A library is synchronised when none of its synchronisations is queued or
 * running and the last one started at least an interval ago, whoever asked
 * for it. The row of the library is locked while this is decided, so two
 * workers never start the same synchronisation twice.
 */
@Injectable()
export class LibrarySyncScheduler {
    private readonly logger = new Logger(LibrarySyncScheduler.name);

    private readonly intervalMs: number;

    public constructor(
        config: ConfigService,
        private readonly prisma: PrismaService,
        private readonly providers: ProviderRegistry,
        private readonly tasks: TasksService,
    ) {
        this.intervalMs = config.getOrThrow<number>("LIBRARY_SYNC_INTERVAL_MINUTES") * 60_000;
    }

    /** Whether the service synchronises its libraries on its own. */
    public get enabled(): boolean {
        return this.intervalMs > 0;
    }

    /**
     * Starts the synchronisations that are due.
     *
     * @param now - The time to judge by.
     * @returns How many were started.
     */
    public async startDue(now = new Date()): Promise<number> {
        if (!this.enabled) return 0;

        const listing = this.providers.all().filter((provider) => provider.can("listing")).map((provider) => provider.name);

        if (listing.length === 0) return 0;

        const libraries = await this.prisma.library.findMany({ where: { provider: { in: listing } }, select: { id: true } });
        let started = 0;

        for (const library of libraries) if (await this.startIfDue(library.id, now)) started++;

        if (started > 0) this.logger.log(`Started ${started} scheduled library synchronisation(s)`);

        return started;
    }

    private async startIfDue(libraryId: bigint, now: Date): Promise<boolean> {
        return await runTransaction(async () => {
            // Raw SQL for correctness: Prisma has no SELECT ... FOR UPDATE, and the lock keeps two workers from starting the same synchronisation.
            await activeClient().$queryRaw(Prisma.sql`SELECT id FROM "file_manager"."library" WHERE id = ${libraryId} FOR UPDATE`);

            const last = await activeClient().task.findFirst({ where: { kind: "library_sync", libraryId }, orderBy: { createdAt: "desc" } });

            if (last && (last.status === "queued" || last.status === "running")) return false;
            if (last && now.getTime() - last.createdAt.getTime() < this.intervalMs) return false;

            const task = await this.tasks.create("library_sync", SCHEDULER_SUBJECT, libraryId, null);

            await this.tasks.enqueue("LIBRARY_SYNC", { taskUuid: task.uuid, libraryId: libraryId.toString(), scheduled: true });

            return true;
        });
    }
}
