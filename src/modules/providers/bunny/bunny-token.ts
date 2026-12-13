import { createHash } from "node:crypto";

/**
 * Signed addresses of a Bunny CDN pull zone with token authentication.
 *
 * The token is the SHA-256 of the security key of the zone, the path and the
 * expiry, in base64url without padding. An address signed this way works until
 * the expiry and only for that path.
 */
export default class BunnyToken {
    /**
     * Signs an address of a pull zone.
     *
     * @param hostUrl - The address of the zone, `https://<zone>.b-cdn.net`.
     * @param path - The path, starting with `/`.
     * @param securityKey - The token authentication key of the zone.
     * @param expiresAt - When the address stops working.
     * @returns The signed address.
     */
    public static sign(hostUrl: string, path: string, securityKey: string, expiresAt: Date): string {
        const expires = Math.floor(expiresAt.getTime() / 1000);
        const token = createHash("sha256").update(`${securityKey}${path}${expires}`).digest("base64url");

        return `${hostUrl.replace(/\/+$/, "")}${path}?token=${token}&expires=${expires}`;
    }
}
