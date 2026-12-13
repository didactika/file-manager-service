/** How a file changed after reading its provider. */
export type StateOutcome = "available" | "updated" | "unchanged" | "pending" | "gone" | "failed";
