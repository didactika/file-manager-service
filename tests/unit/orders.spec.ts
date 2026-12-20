import { describe, expect, it } from "vitest";
import OrderRequesterLibraries from "../../src/config/schemas/order-requester-libraries";
import EnvironmentValidator from "../../src/config/environment.validator";
import AttachmentChoice from "../../src/modules/attachments/attachment-choice";
import AttachmentReplacePolicy from "../../src/modules/attachments/attachment-replace-policy";
import RenditionChoice from "../../src/modules/grants/rendition-choice";
import { OrderAnswers } from "../../src/modules/orders/order-answers";
import OrderIdentity from "../../src/modules/orders/order-identity";
import { IssueReadGrantOrderSchema, ReadAttachmentOrderSchema, StoreAttachmentAddressSchema, StoreAttachmentOrderSchema } from "../../src/modules/orders/order.schemas";

const ORDER = "3f9a6c1e-2b7d-4e8a-9c05-1d2e3f4a5b6c";

describe("the orders", () => {
    it("chooses the lightest rendition with audio: audio-only first, then the smallest size", () => {
        const video = (key: string, sizeBytes: number | null, hasAudio = true) => ({ key, kind: "video" as const, hasAudio, hasVideo: true, sizeBytes });
        const audio = (key: string, sizeBytes: number | null) => ({ key, kind: "audio" as const, hasAudio: true, hasVideo: false, sizeBytes });

        expect(RenditionChoice.withAudio([video("1080p", 900), video("360p", 100), audio("audio-hq", 5000)])[0]?.key).toBe("audio-hq");
        expect(RenditionChoice.withAudio([video("1080p", 900), video("360p", 100), video("240p", 50, false)])[0]?.key).toBe("360p");
        expect(RenditionChoice.withAudio([video("unknown", null), video("720p", 400)])[0]?.key).toBe("720p");
        expect(RenditionChoice.withAudio([video("240p", 50, false)])).toEqual([]);
    });

    it("prefers a rendition derived from the original, even of unknown size, by the height of its picture, never by its name", () => {
        const original = { key: "original", kind: "original" as const, hasAudio: true, hasVideo: true, sizeBytes: 944_211_230 };
        const derived = (key: string, height: number | null) => ({ key, kind: "video" as const, hasAudio: true, hasVideo: true, sizeBytes: null, height });

        expect(RenditionChoice.withAudio([original, derived("hd", 720), derived("small", 240), derived("medium", 360), derived("full", 1080)])[0]?.key).toBe("small");
        expect(RenditionChoice.withAudio([original, derived("unnamed", null), derived("medium", 360)])[0]?.key).toBe("medium");
        expect(RenditionChoice.withAudio([original, derived("unnamed", null)])[0]?.key).toBe("unnamed");
        expect(RenditionChoice.withAudio([original])[0]?.key).toBe("original");
        expect(RenditionChoice.withAudio([original, derived("hd", 720), derived("small", 240), derived("medium", 360)]).map((one) => one.key)).toEqual(["small", "medium", "hd", "original"]);
    });

    it("turns replace into write conditions or a refusal", () => {
        const generated = { origin: "generated" as const, sha256: "a".repeat(64), firedAt: null };
        const manual = { origin: "manual" as const, sha256: "b".repeat(64), firedAt: null };

        expect(AttachmentReplacePolicy.decide(null, "always")).toEqual({ write: true, conditions: {} });
        expect(AttachmentReplacePolicy.decide(manual, "always")).toEqual({ write: true, conditions: {} });
        expect(AttachmentReplacePolicy.decide(null, "generated_only")).toEqual({ write: true, conditions: { ifNoneMatch: "*" } });
        expect(AttachmentReplacePolicy.decide(generated, "generated_only")).toEqual({ write: true, conditions: { ifMatch: "a".repeat(64) } });
        expect(AttachmentReplacePolicy.decide(manual, "generated_only")).toMatchObject({ write: false, reason: "manual_exists" });
        expect(AttachmentReplacePolicy.decide(null, "never")).toEqual({ write: true, conditions: { ifNoneMatch: "*" } });
        expect(AttachmentReplacePolicy.decide(generated, "never")).toMatchObject({ write: false, reason: "exists" });
    });

    it("refuses an order asked for before the write the attachment holds, whatever its policy, and writes a later one under its instant", () => {
        const earlier = new Date("2026-12-11T09:00:00.000Z");
        const later = new Date("2026-12-11T09:05:00.000Z");
        const stored = { origin: "generated" as const, sha256: "a".repeat(64), firedAt: later };

        for (const replace of ["always", "generated_only", "never"] as const) {
            expect(AttachmentReplacePolicy.decide(stored, replace, earlier), replace).toMatchObject({ write: false, reason: "superseded" });
        }

        expect(AttachmentReplacePolicy.decide(stored, "always", new Date("2026-12-11T09:10:00.000Z"))).toEqual({ write: true, conditions: { firedAt: new Date("2026-12-11T09:10:00.000Z") } });
        expect(AttachmentReplacePolicy.decide(stored, "generated_only", later)).toEqual({ write: true, conditions: { ifMatch: "a".repeat(64), firedAt: later } });
        expect(AttachmentReplacePolicy.decide({ ...stored, firedAt: null }, "always", earlier)).toEqual({ write: true, conditions: { firedAt: earlier } });
        expect(AttachmentReplacePolicy.decide(stored, "always")).toEqual({ write: true, conditions: {} });
    });

    it("chooses the attachment an order names: its key, or its language, the same tag before the same primary subtag, the first by key", () => {
        const caption = (key: string, language: string | null, origin: "manual" | "generated" = "manual") => ({ kind: "caption", key, language, origin });
        const stored = [caption("z-es", "es"), caption("b-es-mx", "es-MX"), caption("a-es-ar", "es-AR", "generated"), caption("m-es", "ES", "generated"), caption("pt", "pt-BR"), caption("none", null), { ...caption("a-thumb", "es"), kind: "thumbnail" }];
        const keyOf = (named: { kind: string; key?: string; language?: string; origin?: "manual" | "generated" }) => AttachmentChoice.of(stored, named)?.key;

        expect(keyOf({ kind: "caption", key: "pt" })).toBe("pt");
        expect(keyOf({ kind: "caption", key: "PT" })).toBeUndefined();
        expect(keyOf({ kind: "caption", key: "pt", origin: "generated" })).toBeUndefined();
        expect(keyOf({ kind: "caption", key: "a-thumb" })).toBeUndefined();
        expect(keyOf({ kind: "caption", language: "es" })).toBe("m-es");
        expect(keyOf({ kind: "caption", language: "es", origin: "manual" })).toBe("z-es");
        expect(keyOf({ kind: "caption", language: "ES-mx" })).toBe("b-es-mx");
        expect(keyOf({ kind: "caption", language: "es-CL" })).toBe("a-es-ar");
        expect(keyOf({ kind: "caption", language: "es-CL", origin: "manual" })).toBe("b-es-mx");
        expect(keyOf({ kind: "caption", language: "pt" })).toBe("pt");
        expect(keyOf({ kind: "caption", language: "pt-PT", origin: "generated" })).toBeUndefined();
        expect(keyOf({ kind: "caption", language: "fr" })).toBeUndefined();
        expect(keyOf({ kind: "thumbnail", language: "es" })).toBe("a-thumb");
        expect(keyOf({ kind: "transcript", language: "es" })).toBeUndefined();
        expect(AttachmentChoice.describe({ kind: "caption", key: "es" })).toBe("caption/es");
        expect(AttachmentChoice.describe({ kind: "caption", language: "es", origin: "manual" })).toBe("caption@es");
    });

    it("derives the same version 5 uuid for the same order and purpose, and a different one otherwise", () => {
        const answer = OrderAnswers.uuidOf(ORDER, "answer");

        expect(answer).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
        expect(OrderAnswers.uuidOf(ORDER.toUpperCase(), "answer")).toBe(answer);
        expect(OrderAnswers.uuidOf(ORDER, "grant")).not.toBe(answer);
        expect(OrderAnswers.uuidOf("7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", "answer")).not.toBe(answer);
    });

    it("acts as the signing key when there is one and as the requester otherwise, with only the scopes of its order", () => {
        expect(OrderIdentity.of({ requester: "example-requester", signer: null }, "issue_read_grant", "*")).toMatchObject({ subject: "order:example-requester", method: "order", libraries: "*" });
        expect(OrderIdentity.of({ requester: "example-requester", signer: "example-requester-key" }, "read_attachment", "*").subject).toBe("order:example-requester-key");
        expect([...OrderIdentity.of({ requester: "example-requester", signer: null }, "issue_read_grant", "*").scopes].sort()).toEqual(["files:read", "grants:create"]);
        expect([...OrderIdentity.of({ requester: "example-requester", signer: null }, "store_attachment", "*").scopes].sort()).toEqual(["attachments:write", "files:read"]);
        expect([...OrderIdentity.of({ requester: "example-requester", signer: null }, "read_attachment", "*").scopes]).toEqual(["files:read"]);
    });

    it("reads which libraries each requester reaches, and refuses a value it cannot read", () => {
        const libraries = OrderRequesterLibraries.parse("example-requester=bunny-stream/100001|s3,reports=*")!;

        expect([...(libraries.get("example-requester") as ReadonlySet<string>)]).toEqual(["bunny-stream/100001", "s3"]);
        expect(libraries.get("reports")).toBe("*");
        expect(libraries.get("other")).toBeUndefined();
        expect(OrderRequesterLibraries.parse("")).toBeNull();
        expect(OrderRequesterLibraries.problems("Captioning=s3")).toHaveLength(1);
        expect(OrderRequesterLibraries.problems("example-requester=s3 b")).toHaveLength(1);
        expect(OrderRequesterLibraries.problems("a=s3,a=gcs")).toHaveLength(1);
    });

    it("validates the orders and tells an invalid attachment from an order that cannot be answered", () => {
        const envelope = { uuid: ORDER, fired_at: "2026-12-13T10:00:00Z", request: { uuid: "0b5c7d9e-1f2a-4b3c-8d4e-5f6a7b8c9d0e" }, requester: "example-requester", file: { uuid: "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a" } };
        const attachment = { kind: "caption", key: "caption-es", origin: "generated", media_type: "text/vtt", content: "WEBVTT\n" };

        expect(IssueReadGrantOrderSchema.safeParse({ ...envelope, rendition: "audio" }).success).toBe(true);
        expect(IssueReadGrantOrderSchema.safeParse({ ...envelope, rendition: "audio", expires_in_seconds: 10 }).success).toBe(false);
        expect(IssueReadGrantOrderSchema.safeParse({ ...envelope, requester: "Not A Namespace", rendition: "audio" }).success).toBe(false);
        expect(StoreAttachmentOrderSchema.parse({ ...envelope, attachment, replace: "never" }).attachment).toMatchObject({ encoding: "utf-8", origin: "generated" });

        const invalid = { ...envelope, attachment: { ...attachment, language: "not a language" }, replace: "never" };

        expect(StoreAttachmentOrderSchema.safeParse(invalid).success).toBe(false);
        expect(StoreAttachmentAddressSchema.safeParse(invalid).success).toBe(true);
        expect(StoreAttachmentAddressSchema.safeParse({ ...invalid, request: { uuid: "not-a-uuid" } }).success).toBe(false);
    });

    it("validates read_attachment: a kind and either a key or a language, with an origin or without", () => {
        const envelope = { uuid: ORDER, fired_at: "2026-12-15T10:00:00Z", request: { uuid: "0b5c7d9e-1f2a-4b3c-8d4e-5f6a7b8c9d0e", reference: "example-requester-100001" }, requester: "example-requester", file: { uuid: "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a" } };
        const valid = (attachment: Record<string, unknown>) => ReadAttachmentOrderSchema.safeParse({ ...envelope, attachment }).success;

        expect(ReadAttachmentOrderSchema.parse({ ...envelope, attachment: { kind: "caption", language: "es", origin: "manual" } }).attachment).toEqual({ kind: "caption", language: "es", origin: "manual" });
        expect(ReadAttachmentOrderSchema.parse({ ...envelope, attachment: { kind: "caption", key: "caption-es", language: null, origin: null, label: "left out" } }).attachment).toEqual({ kind: "caption", key: "caption-es" });
        expect(valid({ kind: "caption", language: "pt-BR" })).toBe(true);
        expect(valid({ kind: "caption", language: "mul", origin: "generated" })).toBe(true);
        expect(valid({ kind: "caption" })).toBe(false);
        expect(valid({ kind: "caption", key: "caption-es", language: "es" })).toBe(false);
        expect(valid({ key: "caption-es" })).toBe(false);
        expect(valid({ kind: "caption", language: "not a language" })).toBe(false);
        expect(valid({ kind: "caption", key: "with spaces" })).toBe(false);
        expect(valid({ kind: "caption", language: "es", origin: "imported" })).toBe(false);
        expect(ReadAttachmentOrderSchema.safeParse({ ...envelope, requester: "Not A Namespace", attachment: { kind: "caption", language: "es" } }).success).toBe(false);
    });

    it("needs the broker and the order queue in the subscriber, and nothing of the providers", () => {
        const base = { DATABASE_URL: "postgresql://u:p@db.example.org:5432/service" };

        expect(() => EnvironmentValidator.validate("subscriber", base)).toThrow(/RABBITMQ_URL/);
        expect(EnvironmentValidator.validate("subscriber", { ...base, SERVICE_ENVIRONMENT: "development", RABBITMQ_URL: "amqp://broker.example.org" })).toMatchObject({ ORDER_QUEUE: "file-manager.orders", ORDER_PREFETCH: 16, ORDER_MAX_ATTEMPTS: 5, ORDER_RETRY_DELAY_MS: 10_000 });
    });

    it("refuses to take unsigned orders in a deployed environment unless told to on purpose", () => {
        const base = { DATABASE_URL: "postgresql://u:p@db.example.org:5432/service", RABBITMQ_URL: "amqp://broker.example.org" };

        expect(() => EnvironmentValidator.validate("subscriber", base)).toThrow(/EVENT_SIGNATURE_CHECK is off in a deployed environment/);
        expect(() => EnvironmentValidator.validate("subscriber", { ...base, SERVICE_ENVIRONMENT: "development", NODE_ENV: "production" })).toThrow(/EVENT_SIGNATURE_CHECK/);
        expect(EnvironmentValidator.validate("subscriber", { ...base, EVENT_SIGNATURE_CHECK_OFF_ACCEPTED: "true" })).toMatchObject({ EVENT_SIGNATURE_CHECK: "off" });
        expect(EnvironmentValidator.validate("subscriber", { ...base, EVENT_SIGNATURE_CHECK: "require", EVENT_TRUSTED_KEYS_FILE: "/run/secrets/trusted-keys.json" })).toMatchObject({ EVENT_SIGNATURE_CHECK: "require" });
    });
});
