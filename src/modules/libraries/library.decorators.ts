import { createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { LibraryName } from "../../types/libraries/libraries.types";

/**
 * The library a route names with its two segments, `{provider}/{external_id}`.
 */
export const RouteLibrary = createParamDecorator((_data: unknown, context: ExecutionContext): LibraryName => {
    const { params } = context.switchToHttp().getRequest<{ params: Record<string, string | undefined> }>();

    return { provider: params.provider ?? "", externalId: params.external_id ?? "" };
});
