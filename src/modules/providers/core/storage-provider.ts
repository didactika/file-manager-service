import type { Readable } from "node:stream";
import type { z } from "zod";
import { ProblemError } from "../../../shared/http/problem.error";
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

/**
 * The base class every provider module extends.
 *
 * A module declares its name, its capabilities, the credentials and settings a
 * library of it needs, and implements the operations. What it does not have it
 * leaves to the defaults here, which answer that it is not supported; the API
 * turns that into a 501 with the reason.
 */
export abstract class StorageProvider {
    /** Name of the module, as a library names its provider. */
    public abstract readonly name: string;

    /** Name for people. */
    public abstract readonly title: string;

    /** The provider's own words for its block, its libraries and its files. */
    public abstract readonly terms: ProviderTerms;

    /** What the module can do with a library that has every credential and setting it takes. */
    public abstract readonly capabilities: ReadonlySet<Capability>;

    /** Names of the credentials a library of this provider asks for. */
    public abstract readonly credentialNames: readonly string[];

    /** Names of the credentials that may be left unset. */
    public readonly optionalCredentialNames: readonly string[] = [];

    /** The settings a library of this provider accepts. */
    public abstract readonly settingsSchema: z.ZodType<Record<string, unknown>>;

    /** The largest page the provider lists in one call. */
    public readonly maxPageSize: number = 1000;

    /**
     * Whether its listing tells every attachment of each file. Only then does a
     * synchronisation remove the attachments the listing no longer shows.
     */
    public readonly listsAttachments: boolean = false;

    /**
     * Checks that the library exists and the credentials open it.
     *
     * @param library - The library.
     * @returns Resolves when the library can be used.
     */
    public abstract verifyLibrary(library: LibraryContext): Promise<void>;

    /**
     * Reserves a new file at the provider, before its content arrives.
     *
     * @param library - The library.
     * @param object - The file to reserve.
     * @returns Where the provider keeps it.
     */
    public abstract reserve(library: LibraryContext, object: NewObject): Promise<ReservedObject>;

    /**
     * Writes the content of a file that goes through the service.
     *
     * @param library - The library.
     * @param providerRef - Where the provider keeps the file.
     * @param content - The content.
     * @param sizeBytes - Its size, when known.
     * @param mediaType - Its media type.
     * @returns Resolves when the provider has it.
     */
    public abstract write(library: LibraryContext, providerRef: string, content: Readable, sizeBytes: number | null, mediaType: string): Promise<void>;

    /**
     * Reads what the provider says about a file now.
     *
     * @param library - The library.
     * @param providerRef - Where the provider keeps the file.
     * @returns Its state, or null when the provider does not have it.
     */
    public abstract stat(library: LibraryContext, providerRef: string): Promise<ObjectState | null>;

    /**
     * Reads the content of a file through the service, or one range of it.
     * A module that cannot read a range reads the whole content, without
     * `range` in the answer, which the service then sends whole.
     *
     * @param library - The library.
     * @param providerRef - Where the provider keeps the file.
     * @param rendition - The rendition to read.
     * @param range - The range of bytes asked for, when only one is wanted.
     * @returns The content, with the range it carries when it is one.
     * @throws ProblemError 416 when the range covers no byte of the content.
     */
    public abstract read(library: LibraryContext, providerRef: string, rendition: string, range?: ByteRangeRequest): Promise<ObjectContent>;

    /**
     * Deletes a file and its attachments at the provider. Deleting what is not
     * there is not an error.
     *
     * @param library - The library.
     * @param providerRef - Where the provider keeps the file.
     * @returns Resolves when it is gone.
     */
    public abstract remove(library: LibraryContext, providerRef: string): Promise<void>;

    /**
     * Deletes several files; by default one by one.
     *
     * @param library - The library.
     * @param providerRefs - The files.
     * @returns Resolves when they are gone.
     */
    public async removeMany(library: LibraryContext, providerRefs: readonly string[]): Promise<void> {
        for (const providerRef of providerRefs) await this.remove(library, providerRef);
    }

    /**
     * The renditions of a file; by default only the original.
     *
     * @param _library - The library.
     * @param _providerRef - Where the provider keeps the file.
     * @param mediaType - The media type of the file.
     * @param sizeBytes - The size of the file.
     * @returns The renditions.
     */
    public async renditions(_library: LibraryContext, _providerRef: string, mediaType: string, sizeBytes: number | null): Promise<Rendition[]> {
        return [StorageProvider.original(mediaType, sizeBytes)];
    }

    /**
     * Permission for the client to send the content straight to the provider.
     *
     * @param _library - The library.
     * @param _providerRef - Where the provider keeps the file.
     * @param _object - The file.
     * @param _expiresAt - When the permission stops working.
     * @returns The upload grant.
     */
    public async uploadGrant(_library: LibraryContext, _providerRef: string, _object: NewObject, _expiresAt: Date): Promise<UploadGrant> {
        throw ProblemError.notSupported("direct_upload", this.name);
    }

    /**
     * An address of the provider that serves the content for a short time.
     *
     * The address must carry a signature that stops working at `expiresAt`:
     * a grant redirects to it, and an address that works for ever would outlive
     * the expiry and the revocation of the grant. A module that cannot sign one
     * for this library returns null, and the service streams the content itself,
     * checking the grant as it goes; it never returns a plain address.
     *
     * @param _library - The library.
     * @param _providerRef - Where the provider keeps the file.
     * @param _rendition - The rendition.
     * @param _expiresAt - When the address stops working.
     * @returns The signed address, or null when the provider cannot sign one.
     */
    public async signedReadUrl(_library: LibraryContext, _providerRef: string, _rendition: string, _expiresAt: Date): Promise<string | null> {
        return null;
    }

    /**
     * Asks the provider to fetch the content from an address.
     *
     * @param _library - The library.
     * @param _providerRef - Where the provider keeps the file.
     * @param _sourceUrl - The address.
     * @returns Resolves when the provider has accepted the fetch.
     */
    public async copyFrom(_library: LibraryContext, _providerRef: string, _sourceUrl: string): Promise<void> {
        throw ProblemError.notSupported("copy_from_url", this.name);
    }

    /**
     * Stores an attachment of a file.
     *
     * @param _library - The library.
     * @param _fileRef - Where the provider keeps the file.
     * @param _attachment - The attachment.
     * @returns Where the provider keeps the attachment.
     */
    public async putAttachment(_library: LibraryContext, _fileRef: string, _attachment: AttachmentContent): Promise<string> {
        throw ProblemError.notSupported("attachments", this.name);
    }

    /**
     * Reads an attachment of a file.
     *
     * @param _library - The library.
     * @param _fileRef - Where the provider keeps the file.
     * @param _attachmentRef - Where the provider keeps the attachment.
     * @returns Its content.
     */
    public async readAttachment(_library: LibraryContext, _fileRef: string, _attachmentRef: string): Promise<Buffer> {
        throw ProblemError.notSupported("attachments", this.name);
    }

    /**
     * Deletes an attachment of a file. Deleting what is not there is not an error.
     *
     * @param _library - The library.
     * @param _fileRef - Where the provider keeps the file.
     * @param _attachmentRef - Where the provider keeps the attachment.
     * @returns Resolves when it is gone.
     */
    public async removeAttachment(_library: LibraryContext, _fileRef: string, _attachmentRef: string): Promise<void> {
        throw ProblemError.notSupported("attachments", this.name);
    }

    /**
     * Lists one page of the files of a library.
     *
     * @param _library - The library.
     * @param _cursor - Where the page starts; null for the first one.
     * @param _pageSize - How many files at most.
     * @returns The page.
     */
    public async list(_library: LibraryContext, _cursor: string | null, _pageSize: number): Promise<ListedPage> {
        throw ProblemError.notSupported("listing", this.name);
    }

    /**
     * Checks a signed notice and says which file it is about.
     *
     * @param _library - The library.
     * @param _headers - The headers of the notice.
     * @param _body - The raw body of the notice.
     * @returns The file, or null when the notice is not authentic or not about a file.
     */
    public async verifyNotice(_library: LibraryContext, _headers: Readonly<Record<string, string | string[] | undefined>>, _body: Buffer): Promise<ProviderNotice | null> {
        throw ProblemError.notSupported("webhooks", this.name);
    }

    /**
     * What the module can do with one library, given the settings and the
     * credentials it has: a capability that needs an optional credential or
     * setting is only there when the library has it. By default, everything the
     * module can do.
     *
     * @param _settings - The settings of the library.
     * @param _credentialNames - The names of the credentials the library has.
     * @returns The capabilities.
     */
    public capabilitiesOf(_settings: Readonly<Record<string, unknown>>, _credentialNames: ReadonlySet<string>): ReadonlySet<Capability> {
        return this.capabilities;
    }

    /**
     * Whether the module has a capability, whatever the library.
     *
     * @param capability - The capability.
     * @returns Whether it does.
     */
    public can(capability: Capability): boolean {
        return this.capabilities.has(capability);
    }

    /**
     * Whether the module has a capability with an open library.
     *
     * @param library - The library, with its settings and credentials.
     * @param capability - The capability.
     * @returns Whether it does.
     */
    public canIn(library: LibraryContext, capability: Capability): boolean {
        return this.capabilitiesOf(library.settings, new Set(Object.keys(library.credentials).filter((name) => Boolean(library.credentials[name])))).has(capability);
    }

    /**
     * Fails with 501 when the module lacks a capability.
     *
     * @param capability - The capability.
     */
    public require(capability: Capability): void {
        if (!this.can(capability)) throw ProblemError.notSupported(capability, this.name);
    }

    /**
     * The rendition every file has: its content as it was uploaded.
     *
     * @param mediaType - The media type of the file.
     * @param sizeBytes - Its size.
     * @returns The rendition.
     */
    public static original(mediaType: string, sizeBytes: number | null): Rendition {
        return {
            key: "original",
            kind: "original",
            mediaType,
            hasAudio: mediaType.startsWith("audio/") || mediaType.startsWith("video/"),
            hasVideo: mediaType.startsWith("video/"),
            sizeBytes,
        };
    }
}
