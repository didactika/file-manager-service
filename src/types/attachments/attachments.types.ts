/** The conditions of a write. */
export interface WriteConditions {
    /** The fingerprint the stored attachment must have. */
    readonly ifMatch?: string;
    /** `*`: the attachment must not exist. */
    readonly ifNoneMatch?: string;
}
