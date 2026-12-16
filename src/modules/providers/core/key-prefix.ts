import { z } from "zod";

/**
 * The `prefix` of a library of an object store: the folder under which the
 * service keeps everything of the library. Slashes at its ends are dropped;
 * inside it, every part is a plain name, so that the keys the service writes
 * stay under it: no empty, `.` or `..` part, no backslash and no control
 * character.
 */
export const KeyPrefix = z
    .string()
    .max(255)
    .refine((value) => !value.includes("\\") && ![...value].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127), "prefix must not have backslashes or control characters")
    .refine((value) => {
        const inner = value.replace(/^\/+|\/+$/g, "");

        return inner === "" || !inner.split("/").some((part) => part === "" || part === "." || part === "..");
    }, "prefix must not have empty, . or .. parts");
