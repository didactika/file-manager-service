import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import DatabaseClock from "../../database/database-clock";
import { PrismaService } from "../../database/prisma.service";
import { activeClient } from "../../database/transaction-context";
import { ProblemError } from "../../shared/http/problem.error";
import HashUtils from "../../shared/utils/hash.utils";
import { AuditService } from "../audit/audit.service";
import LibraryAccess from "../auth/library-access";
import { FilesService } from "../files/files.service";
import { RenditionsCache } from "../files/renditions-cache";
import { LibraryResolver } from "../libraries/library.resolver";
import type { GrantCreateSchema } from "../../shared/http/api.schemas";
import type { Identity } from "../../types/auth/identity.types";
import type { FileWithLibrary } from "../../types/files/files.types";
import type { GrantInspection, GrantIssue, GrantRevocation, GrantSheet, GrantStatus, IssuedGrant, OwnedGrantRow, Redemption } from "../../types/grants/grants.types";
import type { ByteRangeRequest, Rendition } from "../../types/providers/provider.types";
import { RenditionPicker } from "./rendition-picker";

/** What a person reads when a grant no longer works, by why. */
const GONE: Record<Exclude<GrantStatus, "active">, string> = {
    revoked: "The read grant was revoked.",
    expired: "The read grant expired.",
    exhausted: "The read grant has no uses left.",
};

/**
 * Read grants: an address of the service that lets someone read a file for a
 * while, without credentials of any kind.
 *
 * The token is 256 random bits and only its SHA-256 is kept; it is returned
 * once, when the grant is created. The status of a grant (`active`,
 * `revoked`, `expired`, `exhausted`) is computed by the database from its
 * columns and its clock, and every decision on it is taken by the database
 * in the statement that acts on it.
 *
 * Redeeming checks the grant, prepares the answer and only then counts the
 * use, in one conditional statement that two redemptions racing for the last
 * use cannot both pass: a redirect to an address the provider signed for at
 * most `READ_URL_SECONDS`, and never beyond the expiry of the grant, counts
 * one use; so does a stream of the content, for providers that cannot sign
 * an address, which is cut when the client leaves and when the grant expires
 * or is revoked. A provider that fails answers 502, or 503 with
 * `Retry-After` when trying again may work; never as if the file were not
 * there.
 */
@Injectable()
export class GrantsService {
    public constructor(
        private readonly config: ConfigService,
        private readonly prisma: PrismaService,
        private readonly files: FilesService,
        private readonly resolver: LibraryResolver,
        private readonly renditions: RenditionsCache,
        private readonly audit: AuditService,
        private readonly picker: RenditionPicker,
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

        if (file.status !== "available") throw ProblemError.conflict("file_not_available", "The content of the file is not available.");

        let rendition = body.rendition;

        if (rendition === "audio") {
            const chosen = await this.picker.lightestWithAudio(file, await this.renditionsOf(file));

            if (!chosen) throw ProblemError.unprocessable("no_audio", "No rendition of the file has audio.");

            rendition = chosen.key;
        } else if (rendition !== "original" && !(await this.renditionsOf(file)).some((one) => one.key === rendition)) {
            throw ProblemError.notFound("Rendition");
        }

        const { grant, url } = await this.issue(identity, file, { rendition, expiresInSeconds: body.expires_in_seconds, maxUses: body.max_uses });

        this.audit.record({ subject: identity.subject, action: "create_grant", target: "file", targetUuid: uuid, result: "ok" });

        return { ...GrantsService.toApi(grant, file.uuid), url };
    }

    /**
     * Reads a grant of a file the identity may see.
     *
     * @param identity - The caller.
     * @param uuid - The grant.
     * @returns The grant with its status; never its address.
     * @throws ProblemError 404 `grant_not_found` when there is no such grant or its file may not be seen.
     */
    public async get(identity: Identity, uuid: string): Promise<Record<string, unknown>> {
        const grant = await this.sheet(Prisma.sql`"grant"."uuid" = ${uuid}::uuid`);
        const file = grant ? await this.prisma.file.findUnique({ where: { id: grant.fileId }, select: { uuid: true } }) : null;

        if (!grant || !file) throw GrantsService.notFound();

        await this.files.find(identity, file.uuid).catch(() => {
            throw GrantsService.notFound();
        });

        return GrantsService.toApi(grant, file.uuid);
    }

    /**
     * The renditions of a file, from what its row keeps while it is fresh.
     *
     * @param file - The file.
     * @returns The renditions.
     */
    public async renditionsOf(file: FileWithLibrary): Promise<Rendition[]> {
        const library = await this.resolver.openRow(file.library);

        return await this.renditions.of(library, file, await DatabaseClock.now(this.prisma));
    }

    /**
     * Saves a grant of a file whose rendition was already checked, in the
     * transaction open when there is one, so that a caller can write the fact
     * that tells about it together with it. Its expiry is set by the database
     * clock. Auditing is the caller's, once the grant is saved.
     *
     * Raw SQL for correctness: the expiry is the database's now plus the
     * duration, in the statement that creates the grant.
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
        const uuid = request.uuid ?? randomUUID();

        await activeClient(this.prisma).$executeRaw`
            INSERT INTO "file_manager"."access_grant" ("uuid", "file_id", "rendition", "token_hash", "expires_at", "max_uses", "created_by", "requester", "created_at")
            VALUES (${uuid}::uuid, ${file.id}, ${request.rendition}, ${HashUtils.sha256(token)}, now() + make_interval(secs => ${seconds}::int), ${request.maxUses ?? null}::int, ${identity.subject}, ${request.requester ?? null}, now())`;

        const grant = await this.sheet(Prisma.sql`"grant"."uuid" = ${uuid}::uuid`);

        return { grant: grant!, url: `${this.config.getOrThrow<string>("PUBLIC_BASE_URL")}/v1/content/${token}` };
    }

    /**
     * Revokes a grant: it stops working at once, and a stream under it is cut
     * at its next check. Revoking it again changes nothing, and keeps when it
     * was first revoked. Whoever may see its file and holds `grants:create`
     * may revoke it, not only whoever created it: a grant is a capability of
     * the file, not of a person.
     *
     * @param identity - The caller.
     * @param uuid - The grant.
     * @throws ProblemError 404 `grant_not_found` when there is no such grant or its file may not be seen.
     */
    public async revoke(identity: Identity, uuid: string): Promise<void> {
        const grant = await this.prisma.accessGrant.findUnique({ where: { uuid }, include: { file: true } });

        if (!grant) throw GrantsService.notFound();

        await this.files.find(identity, grant.file.uuid).catch(() => {
            throw GrantsService.notFound();
        });
        await this.prisma.$executeRaw`UPDATE "file_manager"."access_grant" SET "revoked_at" = now() WHERE "id" = ${grant.id} AND "revoked_at" IS NULL`;

        this.audit.record({ subject: identity.subject, action: "revoke_grant", target: "grant", targetUuid: uuid, result: "ok" });
    }

    /**
     * Revokes grants an order of a requester issued, in the transaction open
     * when there is one: only grants issued for that requester by an order
     * signed alike (the same `created_by`), of files in libraries the identity
     * reaches. Revoking a grant again keeps when it was first revoked, so the
     * same order run twice answers the same. Auditing is the caller's, once
     * the transaction is saved.
     *
     * Raw SQL for correctness: the revocation is timed by the database clock,
     * and keeps the first instant in the statement that writes it.
     *
     * @param identity - The identity of the order, `order:<signer or requester>`.
     * @param requester - The `EVENT_NAMESPACE` of the requester.
     * @param uuids - The grants.
     * @returns The grants revoked, with when, and those not found or not the requester's.
     */
    public async revokeOwned(identity: Identity, requester: string, uuids: readonly string[]): Promise<GrantRevocation> {
        const client = activeClient(this.prisma);
        const candidates = uuids.length === 0 ? [] : await client.$queryRaw<OwnedGrantRow[]>`
            SELECT "grant"."id", "grant"."uuid"::text AS "uuid", "library"."provider", "library"."external_id" AS "externalId"
            FROM "file_manager"."access_grant" AS "grant"
            JOIN "file_manager"."file" AS "file" ON "file"."id" = "grant"."file_id"
            JOIN "file_manager"."library" AS "library" ON "library"."id" = "file"."library_id"
            WHERE "grant"."uuid" = ANY(${[...uuids]}::uuid[])
              AND "grant"."requester" = ${requester}
              AND "grant"."created_by" = ${identity.subject}`;
        const owned = candidates.filter((grant) => LibraryAccess.allows(identity, { provider: grant.provider, externalId: grant.externalId }));
        const revoked = owned.length === 0 ? [] : await client.$queryRaw<{ uuid: string; revokedAt: Date }[]>`
            UPDATE "file_manager"."access_grant"
            SET "revoked_at" = COALESCE("revoked_at", now())
            WHERE "id" = ANY(${owned.map((grant) => grant.id)}::bigint[])
            RETURNING "uuid"::text AS "uuid", "revoked_at" AS "revokedAt"`;
        const found = new Set(revoked.map((grant) => grant.uuid));

        return {
            revoked: uuids.flatMap((uuid) => revoked.filter((grant) => grant.uuid === uuid)),
            notFound: uuids.filter((uuid) => !found.has(uuid)),
        };
    }

    /**
     * Tells what a grant gives without using it, as `HEAD` asks: it checks the
     * grant and its file as a redemption does, but counts no use, asks the
     * provider for no address and reads no content.
     *
     * @param token - The token of the grant.
     * @returns The type of the content, its size when the grant reads the original, and whether the service streams it.
     * @throws ProblemError 404 `grant_not_found` when no grant has this token, 410 `grant_gone` with its `reason` when it no longer works.
     */
    public async inspect(token: string): Promise<GrantInspection> {
        const { grant, file } = await this.working(token);
        const library = await this.resolver.openRow(file.library);
        const original = grant.rendition === "original";

        return {
            mediaType: original ? file.mediaType : "application/octet-stream",
            sizeBytes: original && file.sizeBytes !== null ? Number(file.sizeBytes) : null,
            streamed: !library.provider.canIn(library.context, "signed_urls"),
        };
    }

    /**
     * Redeems a grant.
     *
     * @param token - The token of the grant.
     * @param range - The range of bytes asked for; only a stream serves it, an address of the provider serves its own.
     * @returns Where the content is, or the content.
     * @throws ProblemError 404 `grant_not_found` when no grant has this token, 410 `grant_gone` with its `reason` when it no longer works, 416 when the range is outside the content (no use is counted).
     */
    public async redeem(token: string, range?: ByteRangeRequest): Promise<Redemption> {
        const { grant, file } = await this.working(token);
        const library = await this.resolver.openRow(file.library);
        const now = await DatabaseClock.now(this.prisma);
        const urlExpiry = new Date(Math.min(now.getTime() + this.config.getOrThrow<number>("READ_URL_SECONDS") * 1000, grant.expiresAt.getTime()));
        const url = library.provider.canIn(library.context, "signed_urls") ? await library.provider.signedReadUrl(library.context, file.providerRef, grant.rendition, urlExpiry) : null;

        if (url) {
            await this.use(grant);

            return { kind: "redirect", url };
        }

        const content = await library.provider.read(library.context, file.providerRef, grant.rendition, range);

        try {
            await this.use(grant);
        } catch (error) {
            content.stream.destroy();

            throw error;
        }

        return { kind: "stream", content, grant: { id: grant.id, msUntilExpiry: grant.expiresAt.getTime() - now.getTime() } };
    }

    /**
     * The grant of a token and its file, when both still work.
     *
     * @param token - The token of the grant.
     * @returns The grant and its file.
     * @throws ProblemError 404 `grant_not_found` when no grant has this token, 410 `grant_gone` with its `reason` when it no longer works.
     */
    private async working(token: string): Promise<{ grant: GrantSheet; file: FileWithLibrary }> {
        if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw GrantsService.notFound();

        const grant = await this.sheet(Prisma.sql`"grant"."token_hash" = ${HashUtils.sha256(token)}`);

        if (!grant) throw GrantsService.notFound();
        if (grant.status !== "active") throw this.refused(grant, grant.status);

        const file = await this.prisma.file.findUnique({ where: { id: grant.fileId }, include: { library: true } });

        if (!file || file.status !== "available") throw this.refused(grant, "file_unavailable");

        return { grant, file };
    }

    /**
     * Counts one use of a grant, if it still works.
     *
     * Raw SQL for correctness: one conditional statement checks and counts by
     * the database clock, so two redemptions racing for the last use cannot
     * both win.
     *
     * @param grant - The grant.
     * @throws ProblemError 410 `grant_gone` when it stopped working since it was read.
     */
    private async use(grant: GrantSheet): Promise<void> {
        const counted = await this.prisma.$executeRaw`
            UPDATE "file_manager"."access_grant"
            SET "uses" = "uses" + 1
            WHERE "id" = ${grant.id}
              AND "revoked_at" IS NULL
              AND "expires_at" > now()
              AND ("max_uses" IS NULL OR "uses" < "max_uses")`;

        if (counted > 0) {
            this.audit.record({ subject: "grant", action: "redeem_grant", target: "grant", targetUuid: grant.uuid, result: "ok" });

            return;
        }

        const now = await this.sheet(Prisma.sql`"grant"."id" = ${grant.id}`);

        throw this.refused(grant, now && now.status !== "active" ? now.status : "exhausted");
    }

    /**
     * A grant with its status, computed by the database.
     *
     * Raw SQL for correctness: the status depends on the database clock.
     *
     * @param where - Which grant.
     * @returns The grant, or null when there is none.
     */
    private async sheet(where: Prisma.Sql): Promise<GrantSheet | null> {
        const rows = await activeClient(this.prisma).$queryRaw<GrantSheet[]>`
            SELECT "grant"."id", "grant"."uuid"::text AS "uuid", "grant"."file_id" AS "fileId", "grant"."rendition",
                   "grant"."expires_at" AS "expiresAt", "grant"."max_uses" AS "maxUses", "grant"."uses",
                   "grant"."revoked_at" AS "revokedAt", "grant"."created_at" AS "createdAt",
                   CASE
                       WHEN "grant"."revoked_at" IS NOT NULL THEN 'revoked'
                       WHEN "grant"."expires_at" <= now() THEN 'expired'
                       WHEN "grant"."max_uses" IS NOT NULL AND "grant"."uses" >= "grant"."max_uses" THEN 'exhausted'
                       ELSE 'active'
                   END AS "status"
            FROM "file_manager"."access_grant" AS "grant"
            WHERE ${where}`;

        return rows[0] ?? null;
    }

    /**
     * The refusal of a grant that no longer works, written to the audit log,
     * which is also what the metric `grants.refused` counts.
     *
     * @param grant - The grant.
     * @param reason - Why it no longer works.
     * @returns The error to throw.
     */
    private refused(grant: GrantSheet, reason: Exclude<GrantStatus, "active"> | "file_unavailable"): ProblemError {
        this.audit.record({ subject: "grant", action: "redeem_grant", target: "grant", targetUuid: grant.uuid, result: `grant_${reason}` });

        return ProblemError.gone("grant_gone", reason, reason === "file_unavailable" ? "The content of the file is no longer available." : GONE[reason]);
    }

    /**
     * The answer to a token or a grant that does not exist.
     *
     * @returns The error.
     */
    private static notFound(): ProblemError {
        return new ProblemError(404, "grant_not_found", "Grant not found.");
    }

    /**
     * A grant as the API answers it, without its address.
     *
     * @param grant - The grant.
     * @param fileUuid - The `uuid` of its file.
     * @returns The grant.
     */
    private static toApi(grant: GrantSheet, fileUuid: string): Record<string, unknown> {
        return {
            uuid: grant.uuid,
            file_uuid: fileUuid,
            rendition: grant.rendition,
            status: grant.status,
            expires_at: grant.expiresAt.toISOString(),
            max_uses: grant.maxUses,
            uses: grant.uses,
            revoked_at: grant.revokedAt?.toISOString() ?? null,
            created_at: grant.createdAt.toISOString(),
        };
    }
}
