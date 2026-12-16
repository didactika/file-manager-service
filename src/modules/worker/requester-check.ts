import { Injectable, Logger } from "@nestjs/common";
import { ServiceKeyStore } from "../auth/service-key.store";
import type { Identity } from "../../types/auth/identity.types";
import type { RequesterAccess } from "../../types/tasks/tasks.types";

/**
 * Checks again, when a task runs, the access of whoever asked for it: a task
 * may wait in the queue, and a key revoked or narrowed meanwhile must not
 * still act with what it had.
 *
 * A service key is read again from `AUTH_KEYS_FILE`: a key no longer there,
 * disabled or expired stops the task, and the task keeps only the scopes and
 * libraries both the request and the key have now. A token cannot be read
 * again without the token itself, so a task asked for with one runs with the
 * scopes and libraries it had when it was asked for. A worker without
 * `AUTH_KEYS_FILE`, or one that cannot read it, cannot check a key, and says so once.
 */
@Injectable()
export class RequesterCheck {
    private readonly logger = new Logger(RequesterCheck.name);

    private warned = false;

    public constructor(private readonly keys: ServiceKeyStore) {}

    /**
     * The identity a task runs with.
     *
     * @param access - The access kept with the task.
     * @returns The identity, or null when the key that asked no longer works.
     */
    public async identityOf(access: RequesterAccess): Promise<Identity | null> {
        const asked: Identity = { subject: access.subject, method: access.method, scopes: new Set(access.scopes), libraries: access.libraries === "*" ? "*" : new Set(access.libraries) };

        if (access.method !== "key") return asked;

        const entry = this.keys.enabled() ? await this.keys.entryOf(access.subject.replace(/^key:/, "")) : undefined;

        if (entry === undefined) {
            if (!this.warned) this.logger.warn("The worker cannot read AUTH_KEYS_FILE: tasks asked for with a service key run with the access they had when they were asked for");

            this.warned = true;

            return asked;
        }

        if (!entry) return null;

        const libraries = RequesterCheck.libraries(asked.libraries, entry.libraries === "*" ? "*" : new Set(entry.libraries));

        return { ...asked, scopes: new Set(access.scopes.filter((scope) => entry.scopes.includes(scope))), libraries };
    }

    /**
     * The libraries both lists allow.
     *
     * @param asked - What the request had.
     * @param now - What the key has now.
     * @returns The libraries of both.
     */
    private static libraries(asked: "*" | ReadonlySet<string>, now: "*" | ReadonlySet<string>): "*" | ReadonlySet<string> {
        if (now === "*") return asked;
        if (asked === "*") return now;

        const allows = (list: ReadonlySet<string>, library: string): boolean => list.has(library) || list.has(library.split("/")[0] ?? "");

        return new Set([...[...asked].filter((library) => allows(now, library)), ...[...now].filter((library) => allows(asked, library))]);
    }
}
