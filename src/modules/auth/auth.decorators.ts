import { createParamDecorator, SetMetadata, type ExecutionContext } from "@nestjs/common";
import type { Identity, Scope } from "../../types/auth/identity.types";

/** Metadata key of the scope a route needs. */
export const REQUIRED_SCOPE = "file-manager:required-scope";

/** Metadata key of a route anyone may call. */
export const PUBLIC_ROUTE = "file-manager:public-route";

/** Metadata key of a public route the rate limit leaves out. */
export const OUTSIDE_RATE_LIMIT = "file-manager:outside-rate-limit";

/**
 * The scope a route needs.
 *
 * @param scope - The scope.
 * @returns The decorator.
 */
export const RequireScope = (scope: Scope): MethodDecorator & ClassDecorator => SetMetadata(REQUIRED_SCOPE, scope);

/**
 * Marks a route anyone may call: health, the read grant and the signed notices
 * of the providers, which carry their own proof.
 *
 * @returns The decorator.
 */
export const PublicRoute = (): MethodDecorator & ClassDecorator => SetMetadata(PUBLIC_ROUTE, true);

/**
 * Leaves a public route out of the rate limit, as health is: for a route an
 * extension serves to clients that keep their own pace and share an address.
 * It has no effect on a route that needs a credential.
 *
 * @returns The decorator.
 */
export const OutsideRateLimit = (): MethodDecorator & ClassDecorator => SetMetadata(OUTSIDE_RATE_LIMIT, true);

/** The identity of the caller, set by the guard. */
export const CurrentIdentity = createParamDecorator((_data: unknown, context: ExecutionContext): Identity => {
    const request = context.switchToHttp().getRequest<{ identity?: Identity }>();

    if (!request.identity) throw new Error("No identity on an authenticated route");

    return request.identity;
});
