import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Transform, type Readable } from "node:stream";
import { PrismaService } from "../../database/prisma.service";
import { runTransaction } from "../../database/transaction-context";
import { ProblemError } from "../../shared/http/problem.error";
import HashUtils from "../../shared/utils/hash.utils";
import { FileStateService } from "../files/file-state.service";
import { ProviderCleanup } from "../files/provider-cleanup";
import { LibraryResolver } from "../libraries/library.resolver";
import { ProviderError } from "../providers/core/provider.error";
import type { FileWithLibrary } from "../../types/files/files.types";
import type { OpenLibrary } from "../../types/libraries/library-resolver.types";

/**
 * Uploads that go through the service, for providers that cannot sign one: the
 * content is passed on to the provider as it arrives, never kept on the
 * service's disk nor whole in its memory.
 *
 * One request at a time sends the content of an upload: the request claims the
 * upload in the database before it reads a byte, and a second one is refused
 * with 409 until the first ends. A request that fails hands the upload back,
 * so that it can be sent again until it expires, unless the provider refused
 * the content for good, which fails the file.
 *
 * A file deleted while its content arrives does not keep it: once the
 * provider has it, the content is removed again and the request answered 410.
 */
@Injectable()
export class UploadsService {
    private readonly logger = new Logger(UploadsService.name);

    public constructor(
        private readonly config: ConfigService,
        private readonly prisma: PrismaService,
        private readonly resolver: LibraryResolver,
        private readonly state: FileStateService,
        private readonly cleanup: ProviderCleanup,
    ) {}

    /**
     * Receives the content of a file.
     *
     * @param token - The token of the upload grant.
     * @param body - The content.
     * @param declaredBytes - The `Content-Length` of the request, when given.
     * @param mediaType - The `Content-Type` of the request.
     * @returns The `uuid` of the file, and its status once the content is in.
     * @throws ProblemError 404 when there is no such upload or it expired, 409 when another request is sending it or the content already arrived, 413 when the content is too large.
     */
    public async receive(token: string, body: Readable, declaredBytes: number | null, mediaType: string | undefined): Promise<{ uuid: string; status: string }> {
        if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return UploadsService.refuse(body, ProblemError.notFound("Upload"));
        if (declaredBytes !== null && declaredBytes > this.limit()) return UploadsService.refuse(body, UploadsService.tooLarge());

        const tokenHash = HashUtils.sha256(token);
        const claimed = await this.claim(tokenHash);

        if (!claimed) return UploadsService.refuse(body, await this.whyNotClaimed(tokenHash));

        const upload = await this.prisma.upload.findUniqueOrThrow({ where: { id: claimed }, include: { file: { include: { library: true } } } });

        if (upload.file.status !== "pending_upload") {
            await this.release(claimed);

            return UploadsService.refuse(body, ProblemError.conflict("file_already_available", "The content of this file has already arrived."));
        }

        const status = await this.deliver(await this.resolver.openRow(upload.file.library), upload.file, body, declaredBytes, mediaType ?? upload.file.mediaType, claimed);

        return { uuid: upload.file.uuid, status };
    }

    /**
     * Passes the content of a pending file on to its provider as it arrives,
     * closes its upload and brings the file in line with what the provider
     * says: `available` when the content can already be read, `processing`
     * while the provider prepares it.
     *
     * The request body is destroyed whenever the transfer stops early, so that
     * a refused or broken upload does not keep reading the socket. A refusal
     * of the provider that trying again cannot change fails the file; any
     * other failure leaves it pending its content.
     *
     * @param library - The open library of the file.
     * @param file - The file, pending its content.
     * @param body - The content.
     * @param declaredBytes - Its size, when the client declared it.
     * @param mediaType - Its media type.
     * @param claimed - The upload this request claimed, handed back when it fails.
     * @returns The status of the file once the content is in.
     * @throws ProblemError 413 when the content passes `PROXY_UPLOAD_MAX_BYTES`, 410 `file_deleted` when the file was deleted while it arrived.
     */
    public async deliver(library: OpenLibrary, file: FileWithLibrary, body: Readable, declaredBytes: number | null, mediaType: string, claimed?: bigint): Promise<string> {
        const limit = this.limit();
        let received = 0;
        const counter = new Transform({
            transform(chunk: Buffer, _encoding, callback) {
                received += chunk.length;

                if (received > limit) callback(UploadsService.tooLarge());
                else callback(null, chunk);
            },
        });

        let clientFailed = false;

        counter.on("error", () => {
            clientFailed = true;
            body.destroy();
        });
        body.on("error", (error) => {
            clientFailed = true;
            counter.destroy(error);
        });
        body.on("aborted", () => {
            clientFailed = true;
            counter.destroy(new Error("The client closed the upload"));
        });

        try {
            await library.provider.write(library.context, file.providerRef, body.pipe(counter), declaredBytes, mediaType);
        } catch (error) {
            body.destroy();

            if (!clientFailed && UploadsService.refusedForGood(error)) {
                await this.state.fail(file, "upload_rejected");
            } else if (claimed !== undefined) {
                await this.release(claimed);
            }

            throw error;
        }

        if (!(await this.prisma.file.findUnique({ where: { id: file.id }, select: { id: true } }))) {
            await this.discard(library, file);

            throw ProblemError.gone("file_deleted", "deleted", "The file was deleted while its content arrived.");
        }

        const stat = await library.provider.stat(library.context, file.providerRef);

        await runTransaction(async (tx) => {
            await tx.upload.deleteMany({ where: { fileId: file.id } });
        });

        const outcome = await this.state.apply(library, file, stat ? { ...stat, received: true, sizeBytes: stat.sizeBytes ?? received } : null);

        return outcome === "available" ? "available" : outcome === "failed" ? "failed" : "processing";
    }

    /**
     * Removes the content of a file deleted while it arrived: a removal job is
     * queued first, so that a provider that fails now is asked again, and
     * cancelled once the provider removed it.
     *
     * @param library - The open library of the file.
     * @param file - The file, deleted here.
     */
    private async discard(library: OpenLibrary, file: FileWithLibrary): Promise<void> {
        const jobs = await this.cleanup.scheduleDeletions([file]);

        try {
            await library.provider.remove(library.context, file.providerRef);
            await this.cleanup.cancel(jobs, "removed at once");
        } catch (error) {
            this.logger.warn(`${library.provider.name} could not remove the content of the deleted file ${file.uuid} now; its removal job will: ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    /**
     * Whether the provider refused the content in a way sending it again
     * cannot change: a 4xx that is not a rate limit or a timeout.
     *
     * @param error - What the write threw.
     * @returns Whether it did.
     */
    private static refusedForGood(error: unknown): boolean {
        return error instanceof ProviderError && !error.retryable && error.providerStatus !== undefined && error.providerStatus >= 400 && error.providerStatus < 500;
    }

    /**
     * The largest content this deployment takes through the service.
     *
     * @returns `PROXY_UPLOAD_MAX_BYTES`.
     */
    public limit(): number {
        return this.config.getOrThrow<number>("PROXY_UPLOAD_MAX_BYTES");
    }

    /**
     * The error of a content larger than `PROXY_UPLOAD_MAX_BYTES`.
     *
     * @returns The error.
     */
    public static tooLarge(): ProblemError {
        return new ProblemError(413, "payload_too_large", "The content is larger than this deployment accepts.");
    }

    /**
     * Claims an upload for this request, if it exists, has not expired and no
     * other request holds it.
     *
     * Raw SQL for correctness: the check and the claim are one statement,
     * judged by the database clock, so two requests cannot both claim it.
     *
     * @param tokenHash - The fingerprint of the token.
     * @returns The internal id of the upload, or null when it could not be claimed.
     */
    private async claim(tokenHash: string): Promise<bigint | null> {
        const rows = await this.prisma.$queryRaw<{ id: bigint }[]>`
            UPDATE "file_manager"."upload" SET "claimed_at" = now()
            WHERE "token_hash" = ${tokenHash} AND "expires_at" > now() AND "claimed_at" IS NULL
            RETURNING "id"`;

        return rows[0]?.id ?? null;
    }

    /**
     * Why an upload could not be claimed.
     *
     * Raw SQL for correctness: expiry is judged by the database clock.
     *
     * @param tokenHash - The fingerprint of the token.
     * @returns The error to answer.
     */
    private async whyNotClaimed(tokenHash: string): Promise<ProblemError> {
        const rows = await this.prisma.$queryRaw<{ claimed: boolean }[]>`
            SELECT "claimed_at" IS NOT NULL AS "claimed" FROM "file_manager"."upload" WHERE "token_hash" = ${tokenHash} AND "expires_at" > now()`;

        if (rows[0]?.claimed) return ProblemError.conflict("upload_in_progress", "Another request is sending the content of this upload.");

        return ProblemError.notFound("Upload");
    }

    /**
     * Hands an upload back so that its content can be sent again. A failure to
     * do it is written to the log: the upload then waits until it expires.
     *
     * @param id - The internal id of the upload.
     */
    private async release(id: bigint): Promise<void> {
        await this.prisma.upload.updateMany({ where: { id }, data: { claimedAt: null } }).catch((error: unknown) => {
            this.logger.error(`Could not hand back the upload ${id.toString()}: ${error instanceof Error ? error.message : String(error)}`);
        });
    }

    /**
     * Refuses a request, letting the rest of its body flow away unread so
     * that the answer can be sent.
     *
     * @param body - The body of the request.
     * @param error - The refusal.
     * @returns Never; it throws the refusal.
     */
    private static refuse(body: Readable, error: ProblemError): never {
        body.resume();

        throw error;
    }
}
