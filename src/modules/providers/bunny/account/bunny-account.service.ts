import { Injectable } from "@nestjs/common";
import { z } from "zod";
import { PrismaService } from "../../../../database/prisma.service";
import { ProblemError } from "../../../../shared/http/problem.error";
import { LibrariesService } from "../../../libraries/libraries.service";
import { ProviderError } from "../../core/provider.error";
import { BunnyAccountClient } from "./bunny-account.client";
import { BunnyStorageZoneCreateSchema, BunnyVideoLibraryCreateSchema, BunnyVideoLibraryRegistrationSchema } from "./bunny-account.schemas";
import type { Identity } from "../../../../types/auth/identity.types";
import type { BunnyAccountVideoLibrary, BunnyVideoLibrarySummary } from "../../../../types/providers/bunny-account.types";

/**
 * What the Bunny account adds to the libraries: create a video library or a
 * storage zone at Bunny and register it here with its own key, or register a
 * video library that already exists in the account. The libraries are
 * registered as through `POST /v1/libraries` and `PUT .../credentials`, with
 * the same checks, events and audit; no answer carries a key.
 */
@Injectable()
export class BunnyAccountService {
    public constructor(
        private readonly prisma: PrismaService,
        private readonly libraries: LibrariesService,
        private readonly account: BunnyAccountClient,
    ) {}

    /**
     * The video libraries of the account and whether each one is registered.
     *
     * @returns The libraries, in the order of the account.
     */
    public async videoLibraries(): Promise<BunnyVideoLibrarySummary[]> {
        const libraries = await this.account.videoLibraries();
        const registered = await this.prisma.library.findMany({ where: { provider: "bunny-stream", externalId: { in: libraries.map((one) => String(one.Id)) } }, select: { externalId: true } });
        const known = new Set(registered.map((one) => one.externalId));

        return libraries.map((one) => ({ id: String(one.Id), name: one.Name, library: known.has(String(one.Id)) ? `bunny-stream:${one.Id}` : null }));
    }

    /**
     * Creates a video library at Bunny and registers it.
     *
     * @param identity - The caller.
     * @param body - Its name and settings.
     * @returns The registered library.
     */
    public async createVideoLibrary(identity: Identity, body: z.infer<typeof BunnyVideoLibraryCreateSchema>): Promise<Record<string, unknown>> {
        const created = await BunnyAccountService.named(this.account.createVideoLibrary(body.name));

        return await this.registerVideo(identity, created, body.settings);
    }

    /**
     * Registers a video library that exists in the account.
     *
     * @param identity - The caller.
     * @param id - Its Bunny id.
     * @param body - Its settings.
     * @returns The registered library.
     */
    public async registerVideoLibrary(identity: Identity, id: string, body: z.infer<typeof BunnyVideoLibraryRegistrationSchema>): Promise<Record<string, unknown>> {
        const library = await this.account.videoLibrary(id).catch((error: unknown) => {
            if (error instanceof ProviderError && error.providerStatus === 404) throw ProblemError.notFound("Bunny video library");

            throw error;
        });

        return await this.registerVideo(identity, library, body.settings);
    }

    /**
     * Creates a storage zone at Bunny and registers it, known by its name.
     *
     * @param identity - The caller.
     * @param body - Its name, region and settings.
     * @returns The registered library.
     */
    public async createStorageZone(identity: Identity, body: z.infer<typeof BunnyStorageZoneCreateSchema>): Promise<Record<string, unknown>> {
        const created = await BunnyAccountService.named(this.account.createStorageZone(body.name, body.region));
        const name = `bunny-storage:${created.Name}`;

        await this.libraries.register(identity, {
            provider: "bunny-storage",
            external_id: created.Name,
            name: created.Name,
            settings: { ...(created.StorageHostname ? { storage_endpoint: `https://${created.StorageHostname}` } : {}), ...body.settings },
        });
        await this.libraries.setCredentials(identity, name, { credentials: { password: created.Password ?? "" } });

        return await this.libraries.get(identity, name);
    }

    /**
     * Registers a video library with its key and the host of its pull zone.
     *
     * @param identity - The caller.
     * @param library - The library, as the account API describes it.
     * @param settings - Settings given by the caller, which win over the found ones.
     * @returns The registered library.
     */
    private async registerVideo(identity: Identity, library: BunnyAccountVideoLibrary, settings: Record<string, unknown>): Promise<Record<string, unknown>> {
        const name = `bunny-stream:${library.Id}`;
        const host = settings.cdn_hostname === undefined ? await this.account.pullZoneHost(library).catch(() => null) : null;

        await this.libraries.register(identity, {
            provider: "bunny-stream",
            external_id: String(library.Id),
            name: library.Name,
            settings: { ...(host ? { cdn_hostname: host } : {}), ...settings },
        });
        await this.libraries.setCredentials(identity, name, { credentials: { api_key: library.ApiKey ?? "" } });

        return await this.libraries.get(identity, name);
    }

    /**
     * Waits for a creation at Bunny, answering a refused name as such.
     *
     * @param creation - The call.
     * @returns What Bunny created.
     * @throws ProblemError 422 `bunny_name_rejected` when Bunny refuses the name.
     */
    private static async named<T>(creation: Promise<T>): Promise<T> {
        try {
            return await creation;
        } catch (error) {
            if (error instanceof ProviderError && error.providerStatus === 400) throw ProblemError.unprocessable("bunny_name_rejected", "Bunny refused the name: it is taken or not valid.");

            throw error;
        }
    }
}
