import { Injectable } from "@nestjs/common";
import { ProblemError } from "../../../../shared/http/problem.error";
import { ProviderCallsService } from "../../core/provider-calls.service";
import { BunnyAccountSettings } from "./bunny-account.settings";
import type { BunnyAccountStorageZone, BunnyAccountVideoLibrary } from "../../../../types/providers/bunny-account.types";

/** The provider name of the calls to the account API in `operations.provider_call`. */
const ACCOUNT_PROVIDER = "bunny-account";

/**
 * The account API of Bunny: it creates video libraries and storage zones and
 * lists the video libraries of the account, each with its own key. The
 * provider modules never use it; each library works with its own key.
 */
@Injectable()
export class BunnyAccountClient {
    public constructor(
        private readonly calls: ProviderCallsService,
        private readonly settings: BunnyAccountSettings,
    ) {}

    /**
     * Creates a video library.
     *
     * @param name - Its name.
     * @returns The library, with its key.
     */
    public async createVideoLibrary(name: string): Promise<BunnyAccountVideoLibrary> {
        const response = await this.call("create_video_library", "/videolibrary", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });

        return (await response.json()) as BunnyAccountVideoLibrary;
    }

    /**
     * Reads a video library.
     *
     * @param id - Its Bunny id.
     * @returns The library, with its key.
     */
    public async videoLibrary(id: string): Promise<BunnyAccountVideoLibrary> {
        const response = await this.call("get_video_library", `/videolibrary/${encodeURIComponent(id)}`, { method: "GET" });

        return (await response.json()) as BunnyAccountVideoLibrary;
    }

    /**
     * The video libraries of the account, page after page.
     *
     * @returns The libraries.
     */
    public async videoLibraries(): Promise<BunnyAccountVideoLibrary[]> {
        const libraries: BunnyAccountVideoLibrary[] = [];

        for (let page = 1; ; page += 1) {
            const response = await this.call("list_video_libraries", `/videolibrary?page=${page}&perPage=1000`, { method: "GET" });
            const answer = (await response.json()) as { Items?: BunnyAccountVideoLibrary[]; HasMoreItems?: boolean };

            libraries.push(...(answer.Items ?? []));

            if (!answer.HasMoreItems || (answer.Items ?? []).length === 0) return libraries;
        }
    }

    /**
     * Creates a storage zone.
     *
     * @param name - Its name.
     * @param region - Its main region, such as `DE` or `NY`.
     * @returns The zone, with its password.
     */
    public async createStorageZone(name: string, region: string): Promise<BunnyAccountStorageZone> {
        const response = await this.call("create_storage_zone", "/storagezone", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ Name: name, Region: region, ZoneTier: 0 }) });

        return (await response.json()) as BunnyAccountStorageZone;
    }

    /**
     * Sets the address Bunny sends the notices of a video library to.
     *
     * @param id - The Bunny id of the library.
     * @param url - The address.
     */
    public async setVideoLibraryWebhook(id: string, url: string): Promise<void> {
        await this.call("set_video_library_webhook", `/videolibrary/${encodeURIComponent(id)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ WebhookUrl: url }) });
    }

    /**
     * The host of the pull zone a video library serves its videos from.
     *
     * @param library - The library.
     * @returns The host, or null when it cannot be found.
     */
    public async pullZoneHost(library: BunnyAccountVideoLibrary): Promise<string | null> {
        if (library.StorageZoneId === undefined || library.PullZoneId === undefined) return null;

        const response = await this.call("get_storage_zone", `/storagezone/${encodeURIComponent(String(library.StorageZoneId))}`, { method: "GET" });
        const zone = (await response.json()) as BunnyAccountStorageZone;
        const name = zone.PullZones?.find((one) => one.Id === library.PullZoneId)?.Name;

        return name ? `${name}.b-cdn.net` : null;
    }

    /**
     * A call to the account API, logged in `operations.provider_call` as
     * `bunny-account`.
     *
     * @param operation - What is asked.
     * @param path - The path.
     * @param init - The request.
     * @returns The response.
     * @throws ProblemError 422 when `BUNNY_ACCOUNT_KEY` is not set.
     */
    private async call(operation: string, path: string, init: RequestInit): Promise<Response> {
        const settings = await this.settings.get();

        if (!settings.accessKey) throw ProblemError.unprocessable("bunny_account_not_configured", "The Bunny account routes need BUNNY_ACCOUNT_KEY.");

        return await this.calls.fetch({ provider: ACCOUNT_PROVIDER, operation, library: "bunny-account" }, `${settings.apiUrl}${path}`, {
            ...init,
            headers: { ...(init.headers as Record<string, string> | undefined), accesskey: settings.accessKey, accept: "application/json" },
        });
    }
}
