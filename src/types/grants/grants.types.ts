import type { ObjectContent } from "../providers/provider.types";

/** What redeeming a grant gives: an address of the provider, or the content itself. */
export type Redemption = { kind: "redirect"; url: string } | { kind: "stream"; content: ObjectContent };
