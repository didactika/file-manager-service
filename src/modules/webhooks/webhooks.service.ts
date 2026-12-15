import { Injectable } from "@nestjs/common";
import { ProcessType } from "@prisma/client";
import { ProblemError } from "../../shared/http/problem.error";
import { AuditService } from "../audit/audit.service";
import LibraryNames from "../libraries/library-names";
import { LibraryResolver } from "../libraries/library.resolver";
import { ProcessQueueService } from "../queue/process-queue.service";
import type { LibraryName } from "../../types/libraries/libraries.types";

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
     * @param name - The library the address names: its provider and what identifies it there.
     * @param headers - The headers of the notice.
     * @param body - Its raw body.
     * @returns Resolves once the job is queued.
     * @throws ProblemError 404 when the provider has no such library, 401 when the notice is not authentic.
     */
    public async receive(name: LibraryName, headers: Readonly<Record<string, string | string[] | undefined>>, body: Buffer): Promise<void> {
        const library = await this.resolver.open(null, name);

        library.provider.require("webhooks");

        const notice = await library.provider.verifyNotice(library.context, headers, body);

        if (!notice) {
            this.audit.record({ subject: `provider:${name.provider}`, action: "receive_notice", target: LibraryNames.path(name), result: "unauthorized" });

            throw new ProblemError(401, "invalid_signature", "The signature of the notice does not match its body.");
        }

        await this.queue.enqueue(ProcessType.PROVIDER_NOTIFICATION, { libraryId: library.row.id.toString(), providerRef: notice.providerRef });
    }
}
