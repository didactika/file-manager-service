import { ProblemError } from "../../shared/http/problem.error";
import type { Identity } from "../../types/auth/identity.types";
import type { LibraryName } from "../../types/libraries/libraries.types";

/**
 * Whether an identity may see a library. A library it may not see answers as
 * if it did not exist, so that nobody learns which libraries there are.
 *
 * An identity lists what it may see: `<provider>/<external id>` for one
 * library, `<provider>` for every library of a provider, or `*` for all.
 */
export default class LibraryAccess {
    /**
     * Whether the identity may see the library.
     *
     * @param identity - The caller.
     * @param library - The library.
     * @returns Whether it may.
     */
    public static allows(identity: Identity, library: LibraryName): boolean {
        if (identity.libraries === "*") return true;
        if (library.provider.includes("/")) return false;

        return identity.libraries.has(library.provider) || identity.libraries.has(`${library.provider}/${library.externalId}`);
    }

    /**
     * Fails with 404 when the identity may not see the library.
     *
     * @param identity - The caller.
     * @param library - The library.
     * @param what - What is being looked for, for the message.
     */
    public static require(identity: Identity, library: LibraryName, what = "Library"): void {
        if (!LibraryAccess.allows(identity, library)) throw ProblemError.notFound(what);
    }
}
