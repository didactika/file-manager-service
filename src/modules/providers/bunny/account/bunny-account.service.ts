import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { z } from "zod";
import { PrismaService } from "../../../../database/prisma.service";
import { ProblemError } from "../../../../shared/http/problem.error";
import FileMapper from "../../../files/file.mapper";
import { LibrariesService } from "../../../libraries/libraries.service";
import LibraryNames from "../../../libraries/library-names";
import { LibraryResolver } from "../../../libraries/library.resolver";
import { ProviderError } from "../../core/provider.error";
import { BunnyAccountClient } from "./bunny-account.client";
import { BunnyStorageZoneCreateSchema, BunnyVideoLibraryCreateSchema, BunnyVideoLibraryRegistrationSchema } from "./bunny-account.schemas";
import type { Identity } from "../../../../types/auth/identity.types";
import type { LibraryName, NewLibrary } from "../../../../types/libraries/libraries.types";
import type { BunnyAccountVideoLibrary, BunnyVideoLibrarySummary } from "../../../../types/providers/bunny-account.types";

/**
 * What the Bunny account adds to the libraries: create a video library or a
 * storage zone at Bunny and register it here with its own credential, or
 * register a video library that already exists in the account. The libraries
 * are registered as through `POST /v1/libraries/{provider}` and `PUT .../credentials`,
 * with the same checks, events and audit; no answer carries a credential. A video library
 * is registered with its webhook set at Bunny, unless asked not to: Bunny then
 * tells the service the moment a video is ready, and signs each notice with
 * the read-only key of the library, which the service keeps to check it.
 */
@Injectable()
export class BunnyAccountService {
    public constructor(
        private readonly prisma: PrismaService,
        private readonly libraries: LibrariesService,
        private readonly resolver: LibraryResolver,
        private readonly account: BunnyAccountClient,
        private readonly config: ConfigService,
    ) {}

    /**
     * The video libraries of the account and whether each one is registered.
     *
     * @returns The libraries, in the order of the account.
     */
    public async videoLibraries(): Promise<BunnyVideoLibrarySummary[]> {
        const libraries = await this.account.videoLibraries();
        const registered = await this.prisma.library.findMany({ where: { provider: "bunny-stream", externalId: { in: libraries.map((one) => String(one.Id)) } }, select: { provider: true, externalId: true } });
        const here = new Map(registered.map((one) => [one.externalId, FileMapper.library(one)]));

        return libraries.map((one) => ({ id: String(one.Id), name: one.Name, library: here.get(String(one.Id)) ?? null }));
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

        return await this.registerVideo(identity, created, body);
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
        const library = await this.found(id);

        return await this.registerVideo(identity, library, body);
    }

    /**
     * Sets, at Bunny, the webhook of a video library registered here, and
     * keeps the key Bunny signs its notices with.
     *
     * @param identity - The caller.
     * @param id - Its Bunny id.
     * @returns The address set and the library.
     * @throws ProblemError 404 when Bunny or the service does not have the library, 422 `bunny_webhook_unavailable` when Bunny gives no key to check its notices with.
     */
    public async setVideoLibraryWebhook(identity: Identity, id: string): Promise<Record<string, unknown>> {
        const registered = LibraryNames.of(await this.resolver.find(identity, { provider: "bunny-stream", externalId: id }));
        const library = await this.found(id);

        if (!library.ReadOnlyApiKey) throw ProblemError.unprocessable("bunny_webhook_unavailable", "Bunny gave no read-only key for the library, so its notices could not be checked.");

        const url = await this.notify(identity, registered, library);

        return { webhook_url: url, library: await this.libraries.get(identity, registered) };
    }

    /**
     * Creates a storage zone at Bunny and registers it.
     *
     * @param identity - The caller.
     * @param body - Its name, region and settings.
     * @returns The registered library.
     */
    public async createStorageZone(identity: Identity, body: z.infer<typeof BunnyStorageZoneCreateSchema>): Promise<Record<string, unknown>> {
        const created = await BunnyAccountService.named(this.account.createStorageZone(body.name, body.region));
        const registered = await this.registered(identity, {
            provider: "bunny-storage",
            externalId: created.Name,
            name: created.Name,
            settings: { ...(created.StorageHostname ? { storage_endpoint: `https://${created.StorageHostname}` } : {}), ...body.bunny_storage },
        });

        await this.libraries.setCredentials(identity, registered, { credentials: { password: created.Password ?? "" } });

        return await this.libraries.get(identity, registered);
    }

    /**
     * Registers a video library with its API key and the host of its pull zone.
     *
     * @param identity - The caller.
     * @param library - The library, as the account API describes it.
     * @param options - Settings given by the caller, which win over the found ones, and whether to have Bunny notify the service.
     * @returns The registered library.
     */
    private async registerVideo(identity: Identity, library: BunnyAccountVideoLibrary, options: z.infer<typeof BunnyVideoLibraryRegistrationSchema>): Promise<Record<string, unknown>> {
        const settings = options.bunny_stream;
        const host = settings.cdn_hostname === undefined ? await this.account.pullZoneHost(library).catch(() => null) : null;
        const registered = await this.registered(identity, {
            provider: "bunny-stream",
            externalId: String(library.Id),
            name: library.Name,
            settings: { ...(host ? { cdn_hostname: host } : {}), ...settings },
        });

        await this.libraries.setCredentials(identity, registered, { credentials: { api_key: library.ApiKey ?? "" } });

        if (options.webhook && library.ReadOnlyApiKey) await this.notify(identity, registered, library);

        return await this.libraries.get(identity, registered);
    }

    /**
     * Registers a library and tells how it is named.
     *
     * @param identity - The caller.
     * @param library - The library.
     * @returns Its name: its provider and what identifies it there.
     */
    private async registered(identity: Identity, library: NewLibrary): Promise<LibraryName> {
        await this.libraries.create(identity, library);

        return LibraryNames.of(library);
    }

    /**
     * Keeps the key Bunny signs the notices of a library with and sets its
     * webhook to the address of this service, in that order: a notice never
     * arrives before the service can check it.
     *
     * @param identity - The caller.
     * @param registered - The library here.
     * @param library - The library, as the account API describes it.
     * @returns The address set.
     */
    private async notify(identity: Identity, registered: LibraryName, library: BunnyAccountVideoLibrary): Promise<string> {
        const url = `${this.config.getOrThrow<string>("PUBLIC_BASE_URL")}/v1/providers/${registered.provider}/webhooks/${encodeURIComponent(registered.externalId)}`;

        await this.libraries.setCredentials(identity, registered, { credentials: { webhook_secret: library.ReadOnlyApiKey ?? "" } });
        await this.account.setVideoLibraryWebhook(String(library.Id), url);

        return url;
    }

    /**
     * Reads a video library of the account.
     *
     * @param id - Its Bunny id.
     * @returns The library.
     * @throws ProblemError 404 when the account does not have it.
     */
    private async found(id: string): Promise<BunnyAccountVideoLibrary> {
        return await this.account.videoLibrary(id).catch((error: unknown) => {
            if (error instanceof ProviderError && error.providerStatus === 404) throw ProblemError.notFound("Bunny video library");

            throw error;
        });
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
