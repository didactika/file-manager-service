/** A recorded answer of the API. */
export interface RecordedAnswer {
    readonly method: string;
    readonly route: string;
    readonly status: number;
    readonly contentType: string;
    readonly body: unknown;
}
