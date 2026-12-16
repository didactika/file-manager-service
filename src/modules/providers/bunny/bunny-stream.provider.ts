import { Injectable } from "@nestjs/common";
import { createHmac } from "node:crypto";
import { Readable } from "node:stream";
import { z } from "zod";
import ByteRanges from "../../../shared/http/byte-ranges";
import { ProblemError } from "../../../shared/http/problem.error";
import HashUtils from "../../../shared/utils/hash.utils";
import { StorageProvider } from "../core/storage-provider";
import { ProviderCallsService } from "../core/provider-calls.service";
import BunnyToken from "./bunny-token";
import BunnyTusSignature from "./bunny-tus-signature";
import type {
    AttachmentContent,
    ByteRangeRequest,
    Capability,
    LibraryContext,
    ListedPage,
    NewObject,
    ObjectContent,
    ObjectState,
    ProviderNotice,
    ProviderTerms,
    Rendition,
    ReservedObject,
    UploadGrant,
} from "../../../types/providers/provider.types";
import type { BunnyPage, BunnyVideo } from "../../../types/providers/bunny-stream.types";

/** The status of a Bunny Stream video whose encoding finished. */
const FINISHED = 4;

/** The statuses of a Bunny Stream video that Bunny gave up on: an error, or an upload that failed. */
const FAILED = [5, 6];

/** The first status of a Bunny Stream video whose content arrived: uploaded, then processing and transcoding. */
const UPLOADED = 1;

/** The suffix Bunny gives the language of the captions it generated itself. */
const GENERATED_SUFFIX = "-auto";

/**
 * Bunny Stream, a provider of videos. The library is the video library; the
 * credential is its API key. `cdn_hostname` is the pull zone the videos are
 * served from, and the optional `token_key` credential signs its addresses.
 *
 * The client uploads with TUS straight to Bunny, with a signature that expires.
 * Bunny encodes the video and offers MP4 renditions when the library keeps them;
 * captions are its only kind of attachment, and those Bunny generated itself
 * have a language ending in `-auto`. Bunny notices are checked with an HMAC of
 * the body and are only a hint: the state is read again from the API.
 *
 * Reads are redirected to a signed address of the pull zone only when the
 * library has the `token_key` credential; without it the pull zone would serve
 * an address that never expires, so the service streams the content instead.
 *
 * Bunny lists videos by page number over a list that changes while it is read:
 * a video uploaded or deleted meanwhile moves the others between pages, and one
 * can be left out of the listing. A synchronisation therefore never removes a
 * file only because the listing did not show it: it asks Bunny for that video
 * first.
 */
@Injectable()
export class BunnyStreamProvider extends StorageProvider {
    public readonly name = "bunny-stream";

    public readonly title = "Bunny Stream";

    public readonly terms: ProviderTerms = { block: "bunny_stream", library: "library_id", file: "video_id" };

    public override readonly listsAttachments = true;

    public readonly capabilities: ReadonlySet<Capability> = new Set<Capability>([
        "direct_upload",
        "resumable_upload",
        "signed_urls",
        "renditions",
        "attachments",
        "webhooks",
        "copy_from_url",
        "listing",
    ]);

    public readonly credentialNames: readonly string[] = ["api_key"];

    public override readonly optionalCredentialNames: readonly string[] = ["token_key", "webhook_secret"];

    public readonly settingsSchema = z
        .object({
            api_url: z.url({ protocol: /^https?$/ }).default("https://video.bunnycdn.com"),
            tus_url: z.url({ protocol: /^https?$/ }).default("https://video.bunnycdn.com/tusupload"),
            cdn_hostname: z.string().regex(/^[a-z0-9.-]+(:\d+)?$/i).optional(),
            cdn_scheme: z.enum(["https", "http"]).default("https"),
            collection_id: z.string().max(64).optional(),
            webhook_signature_header: z.string().min(1).max(80).default("x-bunnystream-signature"),
        })
        .strict();

    public override readonly maxPageSize = 1000;

    public constructor(private readonly calls: ProviderCallsService) {
        super();
    }

    /** @inheritdoc */
    public override capabilitiesOf(settings: Readonly<Record<string, unknown>>, credentialNames: ReadonlySet<string>): ReadonlySet<Capability> {
        if (credentialNames.has("token_key") && typeof settings.cdn_hostname === "string") return this.capabilities;

        return new Set([...this.capabilities].filter((capability) => capability !== "signed_urls"));
    }

    /** @inheritdoc */
    public async verifyLibrary(library: LibraryContext): Promise<void> {
        await this.api(library, "list_videos", null, "/videos?page=1&itemsPerPage=1", { method: "GET" });
    }

    /** @inheritdoc */
    public async reserve(library: LibraryContext, object: NewObject): Promise<ReservedObject> {
        const settings = this.settingsSchema.parse(library.settings);
        const response = await this.api(library, "create_video", object.uuid, "/videos", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ title: object.name, ...(settings.collection_id ? { collectionId: settings.collection_id } : {}) }),
        });
        const video = (await response.json()) as BunnyVideo;

        return { providerRef: video.guid, providerData: { status: video.status } };
    }

    /** @inheritdoc */
    public override async uploadGrant(library: LibraryContext, providerRef: string, _object: NewObject, expiresAt: Date): Promise<UploadGrant> {
        const settings = this.settingsSchema.parse(library.settings);
        const expire = Math.floor(expiresAt.getTime() / 1000);
        const signature = BunnyTusSignature.sign(library.externalId, library.credentials.api_key ?? "", expire, providerRef);

        return {
            protocol: "tus",
            url: settings.tus_url,
            headers: { AuthorizationSignature: signature, AuthorizationExpire: String(expire), VideoId: providerRef, LibraryId: library.externalId },
            expiresAt,
        };
    }

    /** @inheritdoc */
    public async write(library: LibraryContext, providerRef: string, content: Readable, sizeBytes: number | null, mediaType: string): Promise<void> {
        await this.api(library, "upload_video", providerRef, `/videos/${encodeURIComponent(providerRef)}`, {
            method: "PUT",
            headers: { "content-type": mediaType, ...(sizeBytes !== null ? { "content-length": String(sizeBytes) } : {}) },
            body: Readable.toWeb(content) as ReadableStream,
            duplex: "half",
            timeoutMs: null,
        } as RequestInit, false);
    }

    /** @inheritdoc */
    public override async copyFrom(library: LibraryContext, providerRef: string, sourceUrl: string): Promise<void> {
        await this.api(library, "fetch_video", providerRef, `/videos/${encodeURIComponent(providerRef)}/fetch`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ url: sourceUrl }),
        });
    }

    /** @inheritdoc */
    public async stat(library: LibraryContext, providerRef: string): Promise<ObjectState | null> {
        const video = await this.video(library, providerRef);

        if (!video) return null;

        return BunnyStreamProvider.stateOf(video);
    }

    /**
     * What a video says of its state.
     *
     * @param video - The video.
     * @returns The state.
     */
    private static stateOf(video: BunnyVideo): ObjectState {
        return {
            ready: video.status === FINISHED,
            received: video.status >= UPLOADED && !FAILED.includes(video.status),
            failed: FAILED.includes(video.status),
            sizeBytes: video.storageSize ?? null,
            mediaType: "video/mp4",
            durationSeconds: video.length ?? null,
            providerData: { status: video.status, available_resolutions: BunnyStreamProvider.resolutions(video), mp4_fallback: Boolean(video.hasMP4Fallback) },
        };
    }

    /** @inheritdoc */
    public override async renditions(library: LibraryContext, providerRef: string, mediaType: string, sizeBytes: number | null): Promise<Rendition[]> {
        const video = await this.video(library, providerRef);
        const renditions = [StorageProvider.original(mediaType, sizeBytes)];

        if (video?.hasMP4Fallback) {
            for (const resolution of BunnyStreamProvider.resolutions(video)) {
                renditions.push({ key: `play_${resolution}`, kind: "video", mediaType: "video/mp4", hasAudio: true, hasVideo: true, sizeBytes: null, height: BunnyStreamProvider.height(resolution) });
            }
        }

        return renditions;
    }

    /** @inheritdoc */
    public override async signedReadUrl(library: LibraryContext, providerRef: string, rendition: string, expiresAt: Date): Promise<string | null> {
        if (!library.credentials.token_key) return null;

        return this.pullZoneUrl(library, `/${encodeURIComponent(providerRef)}/${BunnyStreamProvider.renditionPath(rendition)}`, expiresAt);
    }

    /**
     * An address of the pull zone, signed when the library has the
     * `token_key` credential. Only the service reads an unsigned one: it never
     * leaves the service.
     *
     * @param library - The library.
     * @param path - The path, starting with `/`.
     * @param expiresAt - When a signed address stops working.
     * @returns The address.
     */
    private pullZoneUrl(library: LibraryContext, path: string, expiresAt: Date): string {
        const settings = this.settingsSchema.parse(library.settings);

        if (!settings.cdn_hostname) throw ProblemError.unprocessable("library_setting_missing", "Reading needs the cdn_hostname setting of the library.");

        const host = `${settings.cdn_scheme}://${settings.cdn_hostname}`;

        return library.credentials.token_key ? BunnyToken.sign(host, path, library.credentials.token_key, expiresAt) : `${host}${path}`;
    }

    /**
     * The headers of a read from the pull zone. A library that blocks direct
     * access refuses whoever comes without a `Referer`, so the read names the
     * pull zone itself as where it comes from.
     *
     * @param url - The address read.
     * @returns The headers.
     */
    private static cameFrom(url: string): Record<string, string> {
        return { referer: `${new URL(url).origin}/` };
    }

    /**
     * Reads a rendition through the pull zone, or one range of it, which the
     * pull zone serves. A 404 is content that is not there; a 416, a range
     * outside it; any other refusal (a 403 of a pull zone that does not take
     * the service) is a failure of the provider, never an absence.
     *
     * @param library - The library.
     * @param providerRef - The guid of the video.
     * @param rendition - The rendition.
     * @param range - The range of bytes asked for.
     * @returns The content.
     */
    public async read(library: LibraryContext, providerRef: string, rendition: string, range?: ByteRangeRequest): Promise<ObjectContent> {
        const url = this.pullZoneUrl(library, `/${encodeURIComponent(providerRef)}/${BunnyStreamProvider.renditionPath(rendition)}`, new Date(Date.now() + 3600_000));
        const headers = { ...BunnyStreamProvider.cameFrom(url), ...(range ? { range: ByteRanges.header(range) } : {}) };
        const response = await this.calls.fetch({ provider: this.name, operation: "read_video", library: library.externalId, subject: providerRef, retry: false }, url, { method: "GET", headers, timeoutMs: null, accept: [404, 416] });

        if (response.status === 404 || response.status === 416 || !response.body) {
            await response.body?.cancel().catch(() => undefined);

            if (response.status === 416) throw ProblemError.rangeNotSatisfiable(ByteRanges.readUnsatisfied(response.headers.get("content-range")));

            throw ProblemError.notFound("Content");
        }

        const length = response.headers.get("content-length");
        const sent = response.status === 206 ? ByteRanges.readContentRange(response.headers.get("content-range")) : null;

        return { stream: Readable.fromWeb(response.body as never), sizeBytes: length ? Number(length) : null, mediaType: response.headers.get("content-type") ?? "video/mp4", ...(sent ? { range: sent } : {}) };
    }

    /** @inheritdoc */
    public async remove(library: LibraryContext, providerRef: string): Promise<void> {
        await this.api(library, "delete_video", providerRef, `/videos/${encodeURIComponent(providerRef)}`, { method: "DELETE", accept: [404] } as RequestInit);
    }

    /** @inheritdoc */
    public override async putAttachment(library: LibraryContext, fileRef: string, attachment: AttachmentContent): Promise<string> {
        if (attachment.kind !== "caption") throw ProblemError.unprocessable("attachment_kind_not_supported", "This provider only keeps attachments of kind caption.");

        await this.api(library, "put_caption", fileRef, `/videos/${encodeURIComponent(fileRef)}/captions/${encodeURIComponent(attachment.key)}`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ srclang: attachment.key, label: attachment.label ?? attachment.key, captionsFile: attachment.content.toString("base64") }),
        });

        return `captions/${attachment.key}`;
    }

    /** @inheritdoc */
    public override async readAttachment(library: LibraryContext, fileRef: string, attachmentRef: string): Promise<Buffer> {
        const url = this.pullZoneUrl(library, `/${encodeURIComponent(fileRef)}/${attachmentRef.split("/").map(encodeURIComponent).join("/")}.vtt`, new Date(Date.now() + 300_000));
        const response = await this.calls.fetch({ provider: this.name, operation: "read_caption", library: library.externalId, subject: fileRef }, url, { method: "GET", headers: BunnyStreamProvider.cameFrom(url), accept: [404] });

        if (response.status === 404) throw ProblemError.notFound("Attachment content");

        return Buffer.from(await response.arrayBuffer());
    }

    /** @inheritdoc */
    public override async removeAttachment(library: LibraryContext, fileRef: string, attachmentRef: string): Promise<void> {
        const language = attachmentRef.replace(/^captions\//, "");

        await this.api(library, "delete_caption", fileRef, `/videos/${encodeURIComponent(fileRef)}/captions/${encodeURIComponent(language)}`, { method: "DELETE", accept: [404] } as RequestInit);
    }

    /** @inheritdoc */
    public override async list(library: LibraryContext, cursor: string | null, pageSize: number): Promise<ListedPage> {
        const page = Number(cursor ?? "1");
        const size = Math.min(pageSize, this.maxPageSize);
        const response = await this.api(library, "list_videos", null, `/videos?page=${page}&itemsPerPage=${size}&orderBy=date`, { method: "GET" });
        const answer = (await response.json()) as BunnyPage;
        const items = answer.items.map((video) => ({
            providerRef: video.guid,
            name: video.title,
            folder: null,
            mediaType: "video/mp4",
            sizeBytes: video.storageSize ?? null,
            state: BunnyStreamProvider.stateOf(video),
            attachments: (video.captions ?? []).map((caption) => ({
                kind: "caption",
                key: caption.srclang,
                origin: caption.srclang.endsWith(GENERATED_SUFFIX) ? ("generated" as const) : ("manual" as const),
                language: caption.srclang.slice(0, caption.srclang.endsWith(GENERATED_SUFFIX) ? -GENERATED_SUFFIX.length : undefined) || null,
                label: caption.label ?? null,
                providerRef: `captions/${caption.srclang}`,
                mediaType: "text/vtt",
                sizeBytes: 0,
                sha256: null,
            })),
            renditions: [
                StorageProvider.original("video/mp4", video.storageSize ?? null),
                ...(video.hasMP4Fallback ? BunnyStreamProvider.resolutions(video).map((resolution) => ({ key: `play_${resolution}`, kind: "video" as const, mediaType: "video/mp4", hasAudio: true, hasVideo: true, sizeBytes: null, height: BunnyStreamProvider.height(resolution) })) : []),
            ],
        }));

        return { items, next: page * size < answer.totalItems ? String(page + 1) : null };
    }

    /** @inheritdoc */
    public override async verifyNotice(library: LibraryContext, headers: Readonly<Record<string, string | string[] | undefined>>, body: Buffer): Promise<ProviderNotice | null> {
        const settings = this.settingsSchema.parse(library.settings);
        const secret = library.credentials.webhook_secret;
        const given = headers[settings.webhook_signature_header.toLowerCase()];
        const signature = Array.isArray(given) ? given[0] : given;

        if (!secret || !signature) return null;

        const expected = createHmac("sha256", secret).update(body).digest("hex");

        if (!HashUtils.same(expected, signature.trim().toLowerCase().replace(/^sha256=/, ""))) return null;

        let notice: { VideoLibraryId?: number | string; VideoGuid?: string };

        try {
            notice = JSON.parse(body.toString("utf8")) as typeof notice;
        } catch {
            return null;
        }

        if (String(notice.VideoLibraryId) !== library.externalId || typeof notice.VideoGuid !== "string") return null;

        return { providerRef: notice.VideoGuid };
    }

    /**
     * Reads a video.
     *
     * @param library - The library.
     * @param providerRef - The guid of the video.
     * @returns The video, or null when Bunny does not have it.
     */
    private async video(library: LibraryContext, providerRef: string): Promise<BunnyVideo | null> {
        const response = await this.api(library, "get_video", providerRef, `/videos/${encodeURIComponent(providerRef)}`, { method: "GET", accept: [404] } as RequestInit);

        return response.status === 404 ? null : ((await response.json()) as BunnyVideo);
    }

    /**
     * An HTTP call to the API of the library.
     *
     * @param library - The library.
     * @param operation - What is asked.
     * @param subject - The video the call is about.
     * @param path - The path under the library.
     * @param init - The request.
     * @param retry - Whether to try again on a passing failure.
     * @returns The response.
     */
    private async api(library: LibraryContext, operation: string, subject: string | null, path: string, init: RequestInit, retry = true): Promise<Response> {
        const settings = this.settingsSchema.parse(library.settings);
        const url = `${settings.api_url.replace(/\/+$/, "")}/library/${encodeURIComponent(library.externalId)}${path}`;

        return await this.calls.fetch({ provider: this.name, operation, library: library.externalId, subject, retry }, url, {
            ...init,
            headers: { ...(init.headers as Record<string, string> | undefined), accesskey: library.credentials.api_key ?? "", accept: "application/json" },
        });
    }

    /**
     * The resolutions a video is available in.
     *
     * @param video - The video.
     * @returns The resolutions, `720p` and so on.
     */
    private static resolutions(video: BunnyVideo): string[] {
        return (video.availableResolutions ?? "").split(",").map((one) => one.trim()).filter(Boolean);
    }

    /**
     * The height in pixels of a resolution as Bunny names it.
     *
     * @param resolution - Such as `720p`.
     * @returns The height, or null when the name does not tell it.
     */
    private static height(resolution: string): number | null {
        const match = /^(\d+)p$/.exec(resolution);

        return match ? Number(match[1]) : null;
    }

    /**
     * The path of a rendition under the video.
     *
     * @param rendition - The rendition.
     * @returns The path.
     */
    private static renditionPath(rendition: string): string {
        if (rendition === "original") return "original";
        if (/^play_\d+p$/.test(rendition)) return `${rendition}.mp4`;

        throw ProblemError.notFound("Rendition");
    }
}
