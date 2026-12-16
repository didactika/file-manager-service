import type { MultipartFailure } from "../../types/http/multipart.types";

/** Why a body could not be read. */
export class MultipartError extends Error {
    /**
     * @param failure - What went wrong.
     */
    public constructor(public readonly failure: MultipartFailure) {
        super(failure);
        this.name = "MultipartError";
    }
}
