import type { Attachment, Library } from "@prisma/client";
import ProviderBlock from "../providers/core/provider-block";
import type { StorageProvider } from "../providers/core/storage-provider";
import type { Rendition } from "../../types/providers/provider.types";
import type {
    AttachmentReferenceBody,
    AttachmentSheetBody,
    FileReferenceBody,
    FileSheetBody,
    LibraryReferenceBody,
    MediaBody,
    RenditionSummaryBody,
} from "../../types/events/event.types";
import type { FileWithLibrary } from "../../types/files/files.types";

/**
 * Turns rows into what the API answers and what the events carry. No internal
 * id ever leaves through here.
 */
export default class FileMapper {
    /**
     * A library reference.
     *
     * @param library - The library row.
     * @returns The reference.
     */
    public static library(library: Pick<Library, "provider" | "externalId">): LibraryReferenceBody {
        return { provider: library.provider, external_id: library.externalId };
    }

    /**
     * A file reference.
     *
     * @param file - The file row with its library.
     * @returns The reference.
     */
    public static reference(file: FileWithLibrary): FileReferenceBody {
        return { uuid: file.uuid, library: FileMapper.library(file.library) };
    }

    /**
     * The sheet of a file, for the events.
     *
     * @param file - The file row with its library.
     * @returns The sheet.
     */
    public static sheet(file: FileWithLibrary): FileSheetBody {
        return {
            ...FileMapper.reference(file),
            folder: file.folder,
            name: file.name,
            media_type: file.mediaType,
            size_bytes: file.sizeBytes === null ? null : Number(file.sizeBytes),
            metadata: file.metadata as Record<string, string>,
            ...FileMapper.media(file),
        };
    }

    /**
     * What is known of a file as audio or video: `media`, absent while the
     * provider has told nothing of it.
     *
     * @param file - The file row.
     * @returns The block, or nothing.
     */
    public static media(file: Pick<FileWithLibrary, "durationSeconds">): { media?: MediaBody } {
        return file.durationSeconds === null ? {} : { media: { duration_seconds: file.durationSeconds } };
    }

    /**
     * A file, as the API answers it: what every file has, `media` when it is
     * audio or video and the provider told something of it, and, under the
     * name of its provider, what is the provider's own.
     *
     * @param file - The file row with its library.
     * @param provider - The module of its provider, or undefined when it is not turned on.
     * @param extras - Renditions and attachments, when asked for.
     * @returns The file.
     */
    public static toApi(file: FileWithLibrary, provider: StorageProvider | undefined, extras: { renditions?: Rendition[]; attachments?: Attachment[] } = {}): Record<string, unknown> {
        return {
            uuid: file.uuid,
            library: FileMapper.library(file.library),
            folder: file.folder,
            name: file.name,
            media_type: file.mediaType,
            size_bytes: file.sizeBytes === null ? null : Number(file.sizeBytes),
            status: file.status,
            ...(file.status === "failed" ? { failure_reason: file.failureReason } : {}),
            ...(file.status === "pending_upload" ? { expires_at: file.expiresAt?.toISOString() ?? null } : {}),
            metadata: file.metadata,
            sha256: file.sha256,
            ...FileMapper.media(file),
            ...(provider ? { [provider.terms.block]: ProviderBlock.ofFile(provider, file) } : {}),
            created_at: file.createdAt.toISOString(),
            updated_at: file.updatedAt.toISOString(),
            ...(extras.renditions ? { renditions: extras.renditions.map((one) => FileMapper.renditionToApi(one)) } : {}),
            ...(extras.attachments ? { attachments: extras.attachments.map((one) => FileMapper.attachmentToApi(one)) } : {}),
        };
    }

    /**
     * A rendition, as the API answers it.
     *
     * @param rendition - The rendition.
     * @returns The rendition.
     */
    public static renditionToApi(rendition: Rendition): Record<string, unknown> {
        return {
            key: rendition.key,
            kind: rendition.kind,
            ...(rendition.mediaType ? { media_type: rendition.mediaType } : {}),
            has_audio: rendition.hasAudio,
            has_video: rendition.hasVideo,
            size_bytes: rendition.sizeBytes,
            ...(rendition.height ? { height: rendition.height } : {}),
        };
    }

    /**
     * A rendition, as the events carry it.
     *
     * @param rendition - The rendition.
     * @returns The summary.
     */
    public static renditionSummary(rendition: Rendition): RenditionSummaryBody {
        return { key: rendition.key, kind: rendition.kind, has_audio: rendition.hasAudio, has_video: rendition.hasVideo, size_bytes: rendition.sizeBytes };
    }

    /**
     * An attachment, as the API answers it.
     *
     * @param attachment - The row.
     * @returns The attachment.
     */
    public static attachmentToApi(attachment: Attachment): Record<string, unknown> {
        return { ...FileMapper.attachmentSheet(attachment), updated_at: attachment.updatedAt.toISOString() };
    }

    /**
     * The whole sheet of an attachment, as the API answers it and as
     * `attachment_read` carries it beside its content.
     *
     * @param attachment - The row.
     * @returns The sheet.
     */
    public static attachmentSheet(attachment: Attachment): AttachmentSheetBody {
        return {
            kind: attachment.kind,
            key: attachment.key,
            label: attachment.label,
            language: attachment.language,
            origin: attachment.origin,
            content_state: attachment.contentState,
            sha256: attachment.sha256,
            media_type: attachment.mediaType,
            size_bytes: attachment.sizeBytes,
        };
    }

    /**
     * An attachment, as the events carry it.
     *
     * @param attachment - The row.
     * @returns The reference.
     */
    public static attachmentReference(attachment: Pick<Attachment, "kind" | "key" | "language" | "origin">): AttachmentReferenceBody {
        return { kind: attachment.kind, key: attachment.key, language: attachment.language, origin: attachment.origin };
    }
}
