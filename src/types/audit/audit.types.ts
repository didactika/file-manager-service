/** One line of the audit log. */
export interface AuditEntry {
    /** Who: `key:<id>`, `token:<subject>` or `anonymous`. */
    readonly subject: string;
    /** What: the operation, `create_file` or `GET /v1/files/:uuid` for a refusal. */
    readonly action: string;
    /** On what: a library, `file`, `grant`… */
    readonly target: string;
    /** The `uuid` of the object, when there is one. */
    readonly targetUuid?: string | null;
    /** How it ended: `ok`, `unauthorized`, `forbidden`, `not_found`… */
    readonly result: string;
}
