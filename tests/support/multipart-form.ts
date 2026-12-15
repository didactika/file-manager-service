import type { BuiltForm, FormField, FormFile } from "./types/multipart-form.types";

/**
 * Builds a `multipart/form-data` body with its parts in the order given.
 *
 * @param parts - The fields and files.
 * @returns The body and its `Content-Type`.
 */
export function multipartForm(parts: readonly (FormField | FormFile)[]): BuiltForm {
    const boundary = "----example-boundary-7MA4YWxkTrZu0gW";
    const chunks: Buffer[] = [];

    for (const part of parts) {
        if ("content" in part) {
            chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"; filename="${part.filename}"\r\nContent-Type: ${part.type}\r\n\r\n`), part.content, Buffer.from("\r\n"));
        } else {
            chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"\r\n\r\n${part.value}\r\n`));
        }
    }

    chunks.push(Buffer.from(`--${boundary}--\r\n`));

    return { type: `multipart/form-data; boundary=${boundary}`, body: Buffer.concat(chunks) };
}
