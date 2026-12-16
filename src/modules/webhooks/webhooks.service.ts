import { Injectable } from "@nestjs/common";
import { ProcessType } from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import { ProblemError } from "../../shared/http/problem.error";
import LibraryNames from "../libraries/library-names";
import { LibraryResolver } from "../libraries/library.resolver";
import { ProcessQueueService } from "../queue/process-queue.service";
import { NoticeLimiter } from "./notice-limiter";
import type { LibraryName } from "../../types/libraries/libraries.types";

/**
 * Signed notices of the providers. A notice is only a hint: its signature is
 * checked, a job is queued, and the job reads the real state from the provider
 * before anything is published. A forged or repeated notice costs, at most, one
 * call to the provider.
 *
 * One address may send `WEBHOOK_RATE_LIMIT_PER_MINUTE` notices a minute about
 * one library; past that it gets 429. A notice refused for its signature is
 * not written to the audit log one by one, which a prober would flood: it is
 * counted in `operations.notice_rejection`, per library, address and hour.
 */
@Injectable()
export class WebhooksService {
    public constructor(
        private readonly prisma: PrismaService,
        private readonly resolver: LibraryResolver,
        private readonly queue: ProcessQueueService,
        private readonly limiter: NoticeLimiter,
    ) {}

    /**
     * Receives a notice.
     *
     * @param name - The library the address names: its provider and what identifies it there.
     * @param headers - The headers of the notice.
     * @param body - Its raw body.
     * @param address - The address it came from.
     * @returns Resolves once the job is queued.
     * @throws ProblemError 404 when the provider has no such library, 401 when the notice is not authentic, 429 when the address sent too many.
     */
    public async receive(name: LibraryName, headers: Readonly<Record<string, string | string[] | undefined>>, body: Buffer, address: string): Promise<void> {
        if (!this.limiter.take(LibraryNames.path(name), address)) throw new ProblemError(429, "rate_limited", "Too many notices from this address; try again later.", 60);

        const library = await this.resolver.open(null, name);

        library.provider.require("webhooks");

        const notice = await library.provider.verifyNotice(library.context, headers, body);

        if (!notice) {
            await this.countRejection(name, address);

            throw new ProblemError(401, "invalid_signature", "The signature of the notice does not match its body.");
        }

        await this.queue.enqueue(ProcessType.PROVIDER_NOTIFICATION, { libraryId: library.row.id.toString(), providerRef: notice.providerRef });
    }

    /**
     * Counts a notice refused for its signature in the hour it came.
     *
     * Raw SQL for efficiency and correctness: one statement adds to the count
     * of the hour, which the database clock decides, whoever writes first.
     *
     * @param name - The library.
     * @param address - The address it came from.
     */
    private async countRejection(name: LibraryName, address: string): Promise<void> {
        await this.prisma.$executeRaw`
            INSERT INTO "operations"."notice_rejection" ("provider", "external_id", "address", "window_start", "count", "last_at")
            VALUES (${name.provider}, ${name.externalId}, ${address.slice(0, 64)}, date_trunc('hour', now()), 1, now())
            ON CONFLICT ("provider", "external_id", "address", "window_start")
            DO UPDATE SET "count" = "notice_rejection"."count" + 1, "last_at" = now()`;
    }
}
