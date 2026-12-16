import { Injectable } from "@nestjs/common";
import type { ProcessQueue } from "@prisma/client";
import { runTransaction } from "../../database/transaction-context";
import { AuditService } from "../audit/audit.service";
import { OrderAccess } from "../orders/order-access";
import { OrderAnswers } from "../orders/order-answers";
import { GrantsService } from "./grants.service";
import type { GrantRevocation } from "../../types/grants/grants.types";
import type { RevokeReadGrantDetails } from "../../types/queue/process-details.types";
import type { ProcessOutcome, ProcessRunner } from "../../types/queue/process-queue.types";

/**
 * Runs the order `revoke_read_grant`: revokes the grants it names that an
 * order of the same requester, signed by the same key, issued, of files in
 * the libraries `ORDER_REQUESTER_LIBRARIES` gives the requester, and answers
 * in the same transaction.
 *
 * The answer is `read_grant_revoked` with every grant revoked and when it was
 * first revoked, and the grants it could not revoke in `not_found`; or
 * `read_grant_revocation_refused` with `grant_not_found` when it could revoke
 * none. A grant of somebody else is not found, so nobody learns which grants
 * there are. Revoking is idempotent: a grant revoked already keeps its
 * instant, and the order is answered once however often its job runs.
 */
@Injectable()
export class RevokeReadGrantRunner implements ProcessRunner {
    public constructor(
        private readonly grants: GrantsService,
        private readonly answers: OrderAnswers,
        private readonly audit: AuditService,
        private readonly access: OrderAccess,
    ) {}

    /**
     * Runs the job.
     *
     * @param process - The job.
     * @returns How it went.
     */
    public async run(process: ProcessQueue): Promise<ProcessOutcome> {
        const details = process.details as unknown as RevokeReadGrantDetails;

        if (await this.answers.answered(details.orderUuid)) return { id: process.id, result: "succeeded", reason: "already answered" };

        const identity = this.access.identityOf(details, "revoke_read_grant");
        const revocation = await runTransaction<GrantRevocation>(async () => {
            const done = await this.grants.revokeOwned(identity, details.requester, details.grantUuids);

            if (done.revoked.length === 0) {
                await this.answers.answer(details.orderUuid, {
                    name: "read_grant_revocation_refused",
                    body: {
                        ...OrderAnswers.originOf(details),
                        grants: details.grantUuids.map((uuid) => ({ uuid })),
                        failure: { reason_code: "grant_not_found", message: "No grant named was issued to the requester.", retryable: false },
                    },
                });
            } else {
                await this.answers.answer(details.orderUuid, {
                    name: "read_grant_revoked",
                    body: {
                        ...OrderAnswers.originOf(details),
                        grants: done.revoked.map((grant) => ({ uuid: grant.uuid, revoked_at: grant.revokedAt.toISOString() })),
                        not_found: [...done.notFound],
                    },
                });
            }

            return done;
        });

        for (const grant of revocation.revoked) this.audit.record({ subject: identity.subject, action: "revoke_grant", target: "grant", targetUuid: grant.uuid, result: "ok" });
        for (const uuid of revocation.notFound) this.audit.record({ subject: identity.subject, action: "revoke_grant", target: "grant", targetUuid: uuid, result: "grant_not_found" });

        return { id: process.id, result: "succeeded", reason: `revoked ${revocation.revoked.length}, not found ${revocation.notFound.length}` };
    }
}
