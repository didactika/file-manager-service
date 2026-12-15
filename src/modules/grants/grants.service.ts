import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { PrismaService } from "../../database/prisma.service";
import { activeClient } from "../../database/transaction-context";
import { ProblemError } from "../../shared/http/problem.error";
import HashUtils from "../../shared/utils/hash.utils";
import { AuditService } from "../audit/audit.service";
import { FilesService } from "../files/files.service";
import { LibraryResolver } from "../libraries/library.resolver";
import type { GrantCreateSchema } from "../../types/api/api.schemas";
import type { Identity } from "../../types/auth/identity.types";
import type { FileWithLibrary } from "../../types/files/files.types";
import type { GrantIssue, IssuedGrant, Redemption } from "../../types/grants/grants.types";
import type { Rendition } from "../../types/providers/provider.types";
import RenditionChoice from "./rendition-choice";

/**
 * Read grants: an address of the service that lets someone read a file for a
 * while, without credentials of any kind.
 *
 * The token is 256 random bits and only its SHA-256 is kept; it is returned
 * once, when the grant is created. Redeeming it checks expiry, revocation and
 * uses in one statement, then redirects to an address the provider signed for
 * `READ_URL_SECONDS`, or streams the content when the provider cannot sign one.
 */
@Injectable()
export class GrantsService {
    public constructor(
        private readonly config: ConfigService,
        private readonly prisma: PrismaService,
        private readonly files: FilesService,
        private readonly resolver: LibraryResolver,
        private readonly audit: AuditService,
    ) {}

    /**
     * Creates a read grant.
     *
     * @param identity - The caller.
     * @param uuid - The file.
     * @param body - The rendition, the duration and the uses.
     * @returns The grant with its address, which is never shown again.
     */
    public async create(identity: Identity, uuid: string, body: z.infer<typeof GrantCreateSchema>): Promise<Record<string, unknown>> {
        const file = await this.files.find(identity, uuid);

        if (file.status !== "available") throw ProblemError.conflict("file_not_available", "The content of the file has not arrived yet.");

        let rendition = body.rendition;

        if (rendition === "audio") {
            const chosen = RenditionChoice.lightestWithAudio(await this.renditionsOf(file));

            if (!chosen) throw ProblemError.unprocessable("no_audio", "No rendition of the file has audio.");

            rendition = chosen.key;
        } else if (rendition !== "original" && !(await this.renditionsOf(file)).some((one) => one.key === rendition)) {
            throw ProblemError.notFound("Rendition");
        }

        const { grant, url } = await this.issue(identity, file, { rendition, expiresInSeconds: body.expires_in_seconds, maxUses: body.max_uses });

        this.audit.record({ subject: identity.subject, action: "create_grant", target: "file", targetUuid: uuid, result: "ok" });

        return {
            uuid: grant.uuid,
            file_uuid: file.uuid,
            rendition: grant.rendition,
            url,
            expires_at: grant.expiresAt.toISOString(),
            max_uses: grant.maxUses,
            uses: grant.uses,
        };
    }

    /**
     * The renditions of a file, as its provider tells them now.
     *
     * @param file - The file.
     * @returns The renditions.
     */
    public async renditionsOf(file: FileWithLibrary): Promise<Rendition[]> {
        const library = await this.resolver.openRow(file.library);

        return await library.provider.renditions(library.context, file.providerRef, file.mediaType, file.sizeBytes === null ? null : Number(file.sizeBytes));
    }

    /**
     * Saves a grant of a file whose rendition was already checked, in the
     * transaction open when there is one, so that a caller can write the fact
     * that tells about it together with it. Auditing is the caller's, once the
     * grant is saved.
     *
     * @param identity - Who it is issued for.
     * @param file - The file.
     * @param request - The rendition, the duration and the uses.
     * @returns The grant and its address, which is never shown again.
     */
    public async issue(identity: Identity, file: FileWithLibrary, request: GrantIssue): Promise<IssuedGrant> {
        const max = this.config.getOrThrow<number>("READ_GRANT_MAX_SECONDS");
        const seconds = Math.min(request.expiresInSeconds ?? max, max);
        const token = HashUtils.token();
        const grant = await activeClient(this.prisma).accessGrant.create({
            data: {
                uuid: request.uuid ?? randomUUID(),
                fileId: file.id,
                rendition: request.rendition,
                tokenHash: HashUtils.sha256(token),
                expiresAt: new Date(Date.now() + seconds * 1000),
                maxUses: request.maxUses ?? null,
                createdBy: identity.subject,
            },
        });

        return { grant, url: `${this.config.getOrThrow<string>("PUBLIC_BASE_URL")}/v1/content/${token}` };
    }

    /**
     * Revokes a grant: it stops working at once.
     *
     * @param identity - The caller.
     * @param uuid - The grant.
     */
    public async revoke(identity: Identity, uuid: string): Promise<void> {
        const grant = await this.prisma.accessGrant.findUnique({ where: { uuid }, include: { file: true } });

        if (!grant) throw ProblemError.notFound("Grant");

        await this.files.find(identity, grant.file.uuid).catch(() => {
            throw ProblemError.notFound("Grant");
        });
        await this.prisma.accessGrant.update({ where: { id: grant.id }, data: { revokedAt: new Date() } });

        this.audit.record({ subject: identity.subject, action: "revoke_grant", target: "grant", targetUuid: uuid, result: "ok" });
    }

    /**
     * Redeems a grant.
     *
     * @param token - The token of the grant.
     * @returns Where the content is, or the content.
     * @throws ProblemError 404 when no grant has this token, 410 when it no longer works.
     */
    public async redeem(token: string): Promise<Redemption> {
        if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw ProblemError.notFound("Grant");

        const tokenHash = HashUtils.sha256(token);
        // A single conditional UPDATE counts the use only if the grant is still
        // valid, so two redemptions racing for the last use cannot both win.
        const counted = await this.prisma.$executeRaw`
            UPDATE "file_manager"."access_grant"
            SET "uses" = "uses" + 1
            WHERE "token_hash" = ${tokenHash}
              AND "revoked_at" IS NULL
              AND "expires_at" > now()
              AND ("max_uses" IS NULL OR "uses" < "max_uses")`;
        const grant = await this.prisma.accessGrant.findUnique({ where: { tokenHash }, include: { file: { include: { library: true } } } });

        if (!grant) throw ProblemError.notFound("Grant");

        if (counted === 0) {
            // The audit line is also what the metric `grants.refused` counts.
            const reason = grant.revokedAt ? "grant_revoked" : grant.expiresAt <= new Date() ? "grant_expired" : "grant_exhausted";
            const details = { grant_revoked: "The read grant was revoked.", grant_expired: `The read grant expired at ${grant.expiresAt.toISOString()}.`, grant_exhausted: "The read grant has no uses left." };

            this.audit.record({ subject: "grant", action: "redeem_grant", target: "grant", targetUuid: grant.uuid, result: reason });

            throw new ProblemError(410, reason, details[reason]);
        }

        this.audit.record({ subject: "grant", action: "redeem_grant", target: "grant", targetUuid: grant.uuid, result: "ok" });

        const library = await this.resolver.openRow(grant.file.library);
        const urlExpiry = new Date(Date.now() + this.config.getOrThrow<number>("READ_URL_SECONDS") * 1000);
        const url = library.provider.can("signed_urls") ? await library.provider.signedReadUrl(library.context, grant.file.providerRef, grant.rendition, urlExpiry) : null;

        if (url) return { kind: "redirect", url };

        return { kind: "stream", content: await library.provider.read(library.context, grant.file.providerRef, grant.rendition) };
    }
}
