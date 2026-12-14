import type { Readable } from "node:stream";

/** A file part of a `multipart/form-data` body, handed over as it starts to arrive. */
export interface MultipartFile {
    /** The name of the form field. */
    readonly field: string;
    /** The name the client gave the file. */
    readonly filename: string;
    /** The media type the client declared for the file. */
    readonly mediaType: string;
    /** The content, as it arrives. */
    readonly stream: Readable;
}

/** What the reader does with each part of a body. */
export interface MultipartHandlers {
    /** Receives a plain field. */
    readonly onField: (name: string, value: string) => void;
    /** Receives a file; the reader waits for the promise before reading on. */
    readonly onFile: (file: MultipartFile) => Promise<void>;
}

/** Limits of a `multipart/form-data` body. */
export interface MultipartLimits {
    /** The largest file, in bytes. */
    readonly fileBytes: number;
    /** The largest plain field, in bytes. */
    readonly fieldBytes: number;
    /** The largest block of headers of a part, in bytes. */
    readonly headerBytes: number;
}

/** Why a `multipart/form-data` body was refused. */
export type MultipartFailure = "malformed" | "file_too_large" | "field_too_large";
