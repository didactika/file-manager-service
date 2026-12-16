import type { RequesterLibraries } from "../../types/orders/order.types";

/** A requester, as orders name it: its `EVENT_NAMESPACE`. */
const REQUESTER = /^[a-z0-9][a-z0-9._-]*$/;

/** A library as access lists write it: `<provider>` or `<provider>/<external id>`. */
const LIBRARY = /^[a-z0-9][a-z0-9-]*(\/[^\s/|,=]+)?$/;

/**
 * `ORDER_REQUESTER_LIBRARIES`: which libraries the orders of each requester
 * reach, written as `<requester>=<library>|<library>,<requester>=*`, where a
 * library is `<provider>` or `<provider>/<external id>` and `*` is every one.
 * A requester that is not listed reaches none; an empty value leaves every
 * order reaching every library, as before the variable existed.
 */
export default class OrderRequesterLibraries {
    /**
     * Reads the variable.
     *
     * @param value - The variable as given.
     * @returns The libraries of each requester, or null when the variable is empty.
     * @throws Error when it is not written as it should be.
     */
    public static parse(value: string): RequesterLibraries | null {
        const problems = OrderRequesterLibraries.problems(value);

        if (problems.length > 0) throw new Error(problems.join("; "));

        const entries = OrderRequesterLibraries.entries(value);

        if (entries.length === 0) return null;

        return new Map(entries.map(([requester, libraries]) => [requester, libraries === "*" ? "*" : new Set(libraries.split("|"))]));
    }

    /**
     * What is wrong with the variable.
     *
     * @param value - The variable as given.
     * @returns The problems, empty when there are none.
     */
    public static problems(value: string): string[] {
        const problems: string[] = [];
        const seen = new Set<string>();

        for (const [requester, libraries] of OrderRequesterLibraries.entries(value)) {
            if (!REQUESTER.test(requester)) problems.push(`ORDER_REQUESTER_LIBRARIES: ${requester} is not a requester namespace`);
            if (seen.has(requester)) problems.push(`ORDER_REQUESTER_LIBRARIES: ${requester} appears twice`);

            seen.add(requester);

            if (libraries !== "*" && !libraries.split("|").every((library) => LIBRARY.test(library))) {
                problems.push(`ORDER_REQUESTER_LIBRARIES: the libraries of ${requester} are not <provider> or <provider>/<external id> separated by |`);
            }
        }

        return problems;
    }

    /**
     * The entries of the variable, each a requester and its libraries as written.
     *
     * @param value - The variable as given.
     * @returns The entries.
     */
    private static entries(value: string): [string, string][] {
        return value.split(",").map((one) => one.trim()).filter(Boolean).map((one) => {
            const equals = one.indexOf("=");

            return equals < 0 ? [one, ""] : [one.slice(0, equals).trim(), one.slice(equals + 1).trim()];
        });
    }
}
