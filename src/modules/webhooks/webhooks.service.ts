import { Injectable } from "@nestjs/common";
import { ProcessType } from "@prisma/client";
import { ProblemError } from "../../shared/http/problem.error";
import { AuditService } from "../audit/audit.service";
import { LibraryResolver } from "../libraries/library.resolver";
import { ProcessQueueService } from "../queue/process-queue.service";

/**
 * Signed notices of the providers. A notice is only a hint: its signature is
 * checked, a job is queued, and the job reads the real state from the provider
 * before anything is published. A forged or repeated notice costs, at most, one
 * call to the provider.
 */
@Injectable()
export class WebhooksService {
    public constructor(
        private readonly resolver: LibraryResolver,
        private readonly queue: ProcessQueueService,
        private readonly audit: AuditService,
    ) {}

    /**
     * Receives a notice.
     *
     * @param provider - The provider named in the address.
     * @param libraryName - The library named in the address.
     * @param headers - The headers of the notice.
     * @param body - Its raw body.
     * @returns Resolves once the job is queued.
     * @throws ProblemError 401 when the notice is not authentic.
     */
    public async receive(provider: string, libraryName: string, headers: Readonly<Record<string, string | string[] | undefined>>, body: Buffer): Promise<void> {
        if (!libraryName.startsWith(`${provider}:`)) throw ProblemError.notFound("Library");

        const library = await this.resolver.open(null, libraryName);

        library.provider.require("webhooks");

        const notice = await library.provider.verifyNotice(library.context, headers, body);

        if (!notice) {
            this.audit.record({ subject: `provider:${provider}`, action: "receive_notice", target: libraryName, result: "unauthorized" });

            throw new ProblemError(401, "notice_not_authentic", "The notice is not signed by the provider of this library.");
        }

        await this.queue.enqueue(ProcessType.PROVIDER_NOTIFICATION, { libraryId: library.row.id.toString(), providerRef: notice.providerRef });
    }
}
