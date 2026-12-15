/** A plain field of a test form. */
export interface FormField {
    /** Its name. */
    readonly name: string;
    /** Its value. */
    readonly value: string;
}

/** A file field of a test form. */
export interface FormFile {
    /** The name of the field. */
    readonly name: string;
    /** The name of the file. */
    readonly filename: string;
    /** The media type declared for it. */
    readonly type: string;
    /** Its content. */
    readonly content: Buffer;
}

/** A `multipart/form-data` body ready to send. */
export interface BuiltForm {
    /** The `Content-Type` header, with its boundary. */
    readonly type: string;
    /** The body. */
    readonly body: Buffer;
}
