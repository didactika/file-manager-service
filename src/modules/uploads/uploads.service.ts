import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Transform, type Readable } from "node:stream";
import { PrismaService } from "../../database/prisma.service";
import { runTransaction } from "../../database/transaction-context";
import { ProblemError } from "../../shared/http/problem.error";
import HashUtils from "../../shared/utils/hash.utils";
import { FileStateService } from "../files/file-state.service";
import { LibraryResolver } from "../libraries/library.resolver";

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

        const limit = this.config.getOrThrow<number>("PROXY_UPLOAD_MAX_BYTES");

        if (declaredBytes !== null && declaredBytes > limit) throw new ProblemError(413, "payload_too_large", "The content is larger than this deployment accepts.");

        const library = await this.resolver.openRow(upload.file.library);
        let received = 0;
        const counter = new Transform({
            transform(chunk: Buffer, _encoding, callback) {
                received += chunk.length;

                if (received > limit) callback(new ProblemError(413, "payload_too_large", "The content is larger than this deployment accepts."));
                else callback(null, chunk);
            },
        });

        await library.provider.write(library.context, upload.file.providerRef, body.pipe(counter), declaredBytes, mediaType ?? upload.file.mediaType);

        const stat = await library.provider.stat(library.context, upload.file.providerRef);

        await runTransaction(async (tx) => {
            await tx.upload.delete({ where: { id: upload.id } });
        });
        await this.state.apply(library, upload.file, stat ? { ...stat, sizeBytes: stat.sizeBytes ?? received } : null);

        return { uuid: upload.file.uuid };
    }
}
