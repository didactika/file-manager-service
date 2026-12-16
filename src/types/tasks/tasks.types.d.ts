/**
 * Why a task failed, from a fixed list:
 *
 * - `library_removed`: its library was removed before it finished;
 * - `retries_exhausted`: one of its jobs kept failing until it gave up;
 * - `requester_revoked`: the key of whoever asked for it no longer works;
 * - `scope_missing`: whoever asked for it does not hold the scope it needs.
 */
export type TaskFailureReason = "library_removed" | "retries_exhausted" | "requester_revoked" | "scope_missing";

/** How a completed task went: everything done, some items not done, or removals held back. */
export type TaskOutcomeValue = "clean" | "partial" | "withheld";

/** The scopes and libraries of whoever asked for a task, kept with it and checked again when it runs. */
export interface RequesterAccess {
    /** How it proved who it is. */
    readonly method: "key" | "token" | "order";
    /** Its subject: `key:<id>`, `token:<sub>`, `order:<signer>`. */
    readonly subject: string;
    readonly scopes: readonly string[];
    /** `*`, or `<provider>` and `<provider>/<external id>`. */
    readonly libraries: "*" | readonly string[];
}

/** The counters of one part of a task: a page of a synchronisation, a chunk of a batch. */
export interface TaskPart {
    /** Items done. */
    readonly done: number;
    /** Items that failed. */
    readonly failed: number;
    /** What the part changed, by name: created, updated, deleted, not_found… */
    readonly counts: Readonly<Record<string, number>>;
}

/** How a task ends. */
export type TaskEnding =
    | { readonly status: "completed"; readonly outcome: TaskOutcomeValue; readonly result: Record<string, unknown> }
    | { readonly status: "failed"; readonly reason: TaskFailureReason; readonly result?: Record<string, unknown> };
