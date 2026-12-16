import { createHash } from "node:crypto";

/**
 * The signature of a presigned TUS upload to Bunny Stream.
 *
 * It is not a stored password hash: it is the request signature Bunny's
 * upload protocol defines, the SHA-256 in hexadecimal of the library id, the
 * API key of the library, the expiry in Unix seconds and the video id, in that
 * order. Bunny computes the same digest to check the upload, which is why no
 * other function can be used; the API key is a random credential of Bunny,
 * never a secret a person chose, and never leaves the service.
 */
export default class BunnyTusSignature {
    /**
     * Signs the upload of one video.
     *
     * @param libraryId - The id of the video library.
     * @param apiKey - The API key of the library.
     * @param expiresAt - When the upload stops being accepted, in Unix seconds.
     * @param videoId - The guid of the video.
     * @returns The signature, as Bunny expects it in `AuthorizationSignature`.
     */
    public static sign(libraryId: string, apiKey: string, expiresAt: number, videoId: string): string {
        const request = [libraryId, apiKey, String(expiresAt), videoId].join("");

        return createHash("sha256").update(request, "utf8").digest("hex");
    }
}
