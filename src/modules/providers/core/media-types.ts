/**
 * The media type of a file found in a store without one, guessed from its name.
 */
export default class MediaTypes {
    private static readonly BY_EXTENSION: Readonly<Record<string, string>> = {
        mp4: "video/mp4",
        m4v: "video/x-m4v",
        mov: "video/quicktime",
        webm: "video/webm",
        mkv: "video/x-matroska",
        avi: "video/x-msvideo",
        mp3: "audio/mpeg",
        m4a: "audio/mp4",
        wav: "audio/wav",
        ogg: "audio/ogg",
        flac: "audio/flac",
        pdf: "application/pdf",
        doc: "application/msword",
        docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        odt: "application/vnd.oasis.opendocument.text",
        rtf: "application/rtf",
        txt: "text/plain",
        vtt: "text/vtt",
        srt: "application/x-subrip",
        json: "application/json",
        png: "image/png",
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        webp: "image/webp",
    };

    /**
     * The media type of a name.
     *
     * @param name - The name of the file.
     * @returns The media type, or `application/octet-stream` when unknown.
     */
    public static fromName(name: string): string {
        const extension = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "";

        return MediaTypes.BY_EXTENSION[extension] ?? "application/octet-stream";
    }
}
