import { ProblemError } from "../../shared/http/problem.error";
import type { Identity } from "../../types/auth/identity.types";

/**
 * Whether an identity may see a library. A library it may not see answers as
 * if it did not exist, so that nobody learns which libraries there are.
 */
export default class LibraryAccess {
    /**
     * Whether the identity may see the library.
     *
     * @param identity - The caller.
     * @param library - The library, `<provider>:<external_id>`.
     * @returns Whether it may.
     */
    public static allows(identity: Identity, library: string): boolean {
        return identity.libraries === "*" || identity.libraries.has(library);
    }

    /**
     * Fails with 404 when the identity may not see the library.
     *
     * @param identity - The caller.
     * @param library - The library, `<provider>:<external_id>`.
     * @param what - What is being looked for, for the message.
     */
    public static require(identity: Identity, library: string, what = "Library"): void {
        if (!LibraryAccess.allows(identity, library)) throw ProblemError.notFound(what);
    }
}
