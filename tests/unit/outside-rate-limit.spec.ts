import { Reflector } from "@nestjs/core";
import { ConfigService } from "@nestjs/config";
import type { ExecutionContext } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import { AuthGuard } from "../../src/modules/auth/auth.guard";
import { OutsideRateLimit, PublicRoute } from "../../src/modules/auth/auth.decorators";
import { RequestLimiter } from "../../src/modules/auth/request-limiter";
import type { AuditService } from "../../src/modules/audit/audit.service";
import type { ServiceKeyStore } from "../../src/modules/auth/service-key.store";
import type { TokenVerifier } from "../../src/modules/auth/token.verifier";

class Counted {
    @PublicRoute()
    public read(): void {}
}

class Uncounted {
    @PublicRoute()
    @OutsideRateLimit()
    public read(): void {}
}

const contextOf = (target: { read(): void }, cls: object): ExecutionContext => ({
    getHandler: () => target.read,
    getClass: () => cls,
    switchToHttp: () => ({ getRequest: () => ({ ip: "203.0.113.7", method: "GET", headers: {}, routeOptions: { url: "/v1/example" } }) }),
}) as unknown as ExecutionContext;

describe("a public route outside the rate limit", () => {
    const guardOf = (): AuthGuard => new AuthGuard(new Reflector(), {} as ServiceKeyStore, {} as TokenVerifier, { record: () => undefined } as unknown as AuditService, new RequestLimiter(new ConfigService({ RATE_LIMIT_PER_MINUTE: 2 })));

    it("lets every call through, while a public route that is counted answers 429 past the limit", async () => {
        const guard = guardOf();
        const counted = contextOf(new Counted(), Counted);
        const uncounted = contextOf(new Uncounted(), Uncounted);

        for (let call = 0; call < 5; call++) await expect(guard.canActivate(uncounted)).resolves.toBe(true);

        await expect(guard.canActivate(counted)).resolves.toBe(true);
        await expect(guard.canActivate(counted)).resolves.toBe(true);
        await expect(guard.canActivate(counted)).rejects.toMatchObject({ status: 429 });
    });
});
