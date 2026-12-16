import { SetMetadata } from "@nestjs/common";

/** The metadata key of a route that reads its body as a stream, whatever its type. */
export const STREAM_BODY = "file-manager:stream-body";

/**
 * Marks a route that reads its body itself, as a stream of any media type: the
 * content of an upload, a form, a notice of a provider. Every other route that
 * takes a body takes JSON.
 *
 * @returns The decorator.
 */
export const StreamBody = (): MethodDecorator & ClassDecorator => SetMetadata(STREAM_BODY, true);
