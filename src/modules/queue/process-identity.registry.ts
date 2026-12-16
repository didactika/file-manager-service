import { Injectable } from "@nestjs/common";
import { ProcessType } from "@prisma/client";
import type { ProcessDetailsByType } from "../../types/queue/process-details.types";
import type {
    ProcessIdentity,
    ProcessIdentityReader,
    ProcessIdentityReaders,
    ProcessIdentityResolver,
} from "../../types/queue/process-identity.types";

/**
 * What makes two jobs the same job, per type: a second job with the same
 * identity is not queued while the first one is unfinished.
 */
@Injectable()
export class ProcessIdentityRegistry implements ProcessIdentityResolver {
    private static readonly READERS: ProcessIdentityReaders = {
        [ProcessType.PROVIDER_NOTIFICATION]: ({ libraryId, providerRef }) => [libraryId, providerRef],
        [ProcessType.UPLOAD_VERIFICATION]: ({ fileUuid }) => [fileUuid],
        [ProcessType.LIBRARY_SYNC]: ({ libraryId }) => [libraryId],
        [ProcessType.LIBRARY_SYNC_PAGE]: ({ taskUuid, page }) => [taskUuid, String(page)],
        [ProcessType.BATCH_UPDATE]: ({ taskUuid }) => [taskUuid],
        [ProcessType.BATCH_DELETE]: ({ taskUuid }) => [taskUuid],
        [ProcessType.RETENTION_CLEANUP]: ({ target }) => [target],
        [ProcessType.ISSUE_READ_GRANT]: ({ orderUuid }) => [orderUuid],
        [ProcessType.STORE_ATTACHMENT]: ({ orderUuid }) => [orderUuid],
        [ProcessType.READ_ATTACHMENT]: ({ orderUuid }) => [orderUuid],
        [ProcessType.REVOKE_READ_GRANT]: ({ orderUuid }) => [orderUuid],
        [ProcessType.PROVIDER_ORPHAN_CLEANUP]: ({ libraryId, providerRef }) => [libraryId, providerRef],
        [ProcessType.PROVIDER_OBJECT_DELETION]: ({ libraryId, providerRef }) => [libraryId, providerRef],
    };

    /**
     * The identity of a job.
     *
     * @param type - The type of the job.
     * @param details - Its details.
     * @returns The identity.
     */
    public identityOf<T extends ProcessType>(type: T, details: ProcessDetailsByType[T]): ProcessIdentity {
        const reader = ProcessIdentityRegistry.READERS[type] as ProcessIdentityReader<T>;

        return reader(details);
    }
}
