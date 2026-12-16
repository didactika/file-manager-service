/** Every scope the API knows. */
export const SCOPES = [
    "files:read",
    "files:write",
    "files:delete",
    "attachments:write",
    "grants:create",
    "libraries:admin",
    "operations:read",
] as const;
