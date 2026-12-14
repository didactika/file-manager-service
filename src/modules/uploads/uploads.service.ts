import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Transform, type Readable } from "node:stream";
import { PrismaService } from "../../database/prisma.service";
import { runTransaction } from "../../database/transaction-context";
import { ProblemError } from "../../shared/http/problem.error";
import HashUtils from "../../shared/utils/hash.utils";
import { FileStateService } from "../files/file-state.service";
import { LibraryResolver } from "../libraries/library.resolver";
import type { FileWithLibrary } from "../../types/files/files.types";
import type { OpenLibrary } from "../../types/libraries/library-resolver.types";

/**
 * Uploads that go through the service, for providers that cannot sign one: the
 * content is passed on to the provider as it arrives, never kept on the
 * service's disk nor whole in its memory.
 */
@Injectable()
export class UploadsService {
    public constructor(
        private readonly config: ConfigService,
        private readonly prisma: PrismaService,
        private readonly resolver: LibraryResolver,
        private readonly state: FileStateService,
    ) {}

    /**
     * Receives the content of a file.
     *
     * @param token - The token of the upload grant.
     * @param body - The content.
     * @param declaredBytes - The `Content-Length` of the request, when given.
     * @param mediaType - The `Content-Type` of the request.
     * @returns The `uuid` of the file, now available.
     */
    public async receive(token: string, body: Readable, declaredBytes: number | null, mediaType: string | undefined): Promise<{ uuid: string }> {
        if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw ProblemError.notFound("Upload");

        const upload = await this.prisma.upload.findUnique({ where: { tokenHash: HashUtils.sha256(token) }, include: { file: { include: { library: true } } } });

        if (!upload || upload.expiresAt <= new Date()) throw ProblemError.notFound("Upload");
        if (upload.file.status !== "pending") throw ProblemError.conflict("file_already_available", "The content of this file has already arrived.");

        if (declaredBytes !== null && declaredBytes > this.limit()) throw UploadsService.tooLarge();

        await this.deliver(await this.resolver.openRow(upload.file.library), upload.file, body, declaredBytes, mediaType ?? upload.file.mediaType);

        return { uuid: upload.file.uuid };
    }

    /**
     * Passes the content of a pending file on to its provider as it arrives,
     * closes its upload and brings the file in line with what the provider
     * says: `available` when the content can already be read, `pending` while
     * the provider still processes it.
     *
     * @param library - The open library of the file.
     * @param file - The file, pending its content.
     * @param body - The content.
     * @param declaredBytes - Its size, when the client declared it.
     * @param mediaType - Its media type.
     * @throws ProblemError 413 when the content passes `PROXY_UPLOAD_MAX_BYTES`.
     */
    public async deliver(library: OpenLibrary, file: FileWithLibrary, body: Readable, declaredBytes: number | null, mediaType: string): Promise<void> {
        const limit = this.limit();
        let received = 0;
        const counter = new Transform({
            transform(chunk: Buffer, _encoding, callback) {
                received += chunk.length;

                if (received > limit) callback(UploadsService.tooLarge());
                else callback(null, chunk);
            },
        });

        await library.provider.write(library.context, file.providerRef, body.pipe(counter), declaredBytes, mediaType);

        const stat = await library.provider.stat(library.context, file.providerRef);

        await runTransaction(async (tx) => {
            await tx.upload.deleteMany({ where: { fileId: file.id } });
        });
        await this.state.apply(library, file, stat ? { ...stat, sizeBytes: stat.sizeBytes ?? received } : null);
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
}
