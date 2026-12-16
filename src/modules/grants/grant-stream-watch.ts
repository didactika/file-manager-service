import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Readable } from "node:stream";
import { PrismaService } from "../../database/prisma.service";
import type { ClientConnection } from "../../types/grants/grants.types";

/**
 * Keeps a content streamed under a grant within what the grant allows: the
 * stream from the provider is cut when the client goes away, when the grant
 * expires and when it is revoked, which is checked every
 * `GRANT_STREAM_CHECK_SECONDS` while the content flows. Nothing of the
 * provider stays open after the reply ends.
 */
@Injectable()
export class GrantStreamWatch {
    private readonly logger = new Logger(GrantStreamWatch.name);

    private readonly everyMs: number;

    public constructor(
        config: ConfigService,
        private readonly prisma: PrismaService,
    ) {
        this.everyMs = config.getOrThrow<number>("GRANT_STREAM_CHECK_SECONDS") * 1000;
    }

    /**
     * Watches a stream until it ends.
     *
     * @param grantId - The internal id of the grant.
     * @param msUntilExpiry - How long until the grant expires, by the database clock.
     * @param stream - The content from the provider.
     * @param connection - The connection of the client, when the reply exposes it.
     */
    public watch(grantId: bigint, msUntilExpiry: number, stream: Readable, connection?: ClientConnection): void {
        const cut = (why: string): void => {
            if (stream.destroyed) return;

            this.logger.log(`Stopped a read under the grant ${grantId.toString()}: ${why}`);
            stream.destroy();
        };
        const gone = (): void => cut("the client went away");
        const expiry = setTimeout(() => cut("the grant expired"), Math.max(0, msUntilExpiry));
        const check = setInterval(() => {
            void this.stillWorks(grantId).then((works) => {
                if (!works) cut("the grant was revoked or expired");
            }).catch((error: unknown) => {
                this.logger.warn(`Could not check the grant ${grantId.toString()} while streaming: ${error instanceof Error ? error.message : String(error)}`);
            });
        }, this.everyMs);
        const stop = (): void => {
            clearTimeout(expiry);
            clearInterval(check);
            connection?.off("close", gone);
        };

        expiry.unref();
        check.unref();
        connection?.once("close", gone);
        stream.once("close", stop);
        stream.once("end", stop);
        stream.once("error", stop);
    }

    /**
     * Whether a grant has neither been revoked nor expired. A grant whose last
     * use is the one being streamed still works for that use.
     *
     * Raw SQL for correctness: expiry is judged by the database clock.
     *
     * @param grantId - The internal id of the grant.
     * @returns Whether it does.
     */
    private async stillWorks(grantId: bigint): Promise<boolean> {
        const rows = await this.prisma.$queryRaw<{ works: boolean }[]>`
            SELECT ("revoked_at" IS NULL AND "expires_at" > now()) AS "works" FROM "file_manager"."access_grant" WHERE "id" = ${grantId}`;

        return rows[0]?.works === true;
    }
}
