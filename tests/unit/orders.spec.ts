import { describe, expect, it } from "vitest";
import EnvironmentValidator from "../../src/config/environment.validator";
import AttachmentReplacePolicy from "../../src/modules/attachments/attachment-replace-policy";
import RenditionChoice from "../../src/modules/grants/rendition-choice";
import { OrderAnswers } from "../../src/modules/orders/order-answers";
import OrderIdentity from "../../src/modules/orders/order-identity";
import { IssueReadGrantOrderSchema, StoreAttachmentAddressSchema, StoreAttachmentOrderSchema } from "../../src/types/orders/order.schemas";

const ORDER = "3f9a6c1e-2b7d-4e8a-9c05-1d2e3f4a5b6c";

describe("the orders", () => {
    it("chooses the lightest rendition with audio: audio-only first, then the smallest size", () => {
        const video = (key: string, sizeBytes: number | null, hasAudio = true) => ({ key, kind: "video" as const, hasAudio, hasVideo: true, sizeBytes });
        const audio = (key: string, sizeBytes: number | null) => ({ key, kind: "audio" as const, hasAudio: true, hasVideo: false, sizeBytes });

        expect(RenditionChoice.lightestWithAudio([video("1080p", 900), video("360p", 100), audio("audio-hq", 5000)])?.key).toBe("audio-hq");
        expect(RenditionChoice.lightestWithAudio([video("1080p", 900), video("360p", 100), video("240p", 50, false)])?.key).toBe("360p");
        expect(RenditionChoice.lightestWithAudio([video("unknown", null), video("720p", 400)])?.key).toBe("720p");
        expect(RenditionChoice.lightestWithAudio([video("240p", 50, false)])).toBeUndefined();
    });

    it("turns replace into write conditions or a refusal", () => {
        const generated = { origin: "generated" as const, sha256: "a".repeat(64) };
        const manual = { origin: "manual" as const, sha256: "b".repeat(64) };

        expect(AttachmentReplacePolicy.decide(null, "always")).toEqual({ write: true, conditions: {} });
        expect(AttachmentReplacePolicy.decide(manual, "always")).toEqual({ write: true, conditions: {} });
        expect(AttachmentReplacePolicy.decide(null, "generated_only")).toEqual({ write: true, conditions: { ifNoneMatch: "*" } });
        expect(AttachmentReplacePolicy.decide(generated, "generated_only")).toEqual({ write: true, conditions: { ifMatch: "a".repeat(64) } });
        expect(AttachmentReplacePolicy.decide(manual, "generated_only")).toMatchObject({ write: false, reason: "manual_exists" });
        expect(AttachmentReplacePolicy.decide(null, "never")).toEqual({ write: true, conditions: { ifNoneMatch: "*" } });
        expect(AttachmentReplacePolicy.decide(generated, "never")).toMatchObject({ write: false, reason: "exists" });
    });

    it("derives the same version 5 uuid for the same order and purpose, and a different one otherwise", () => {
        const answer = OrderAnswers.uuidOf(ORDER, "answer");

        expect(answer).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
        expect(OrderAnswers.uuidOf(ORDER.toUpperCase(), "answer")).toBe(answer);
        expect(OrderAnswers.uuidOf(ORDER, "grant")).not.toBe(answer);
        expect(OrderAnswers.uuidOf("7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", "answer")).not.toBe(answer);
    });

    it("acts as the signing key when there is one and as the requester otherwise, on every library", () => {
        expect(OrderIdentity.of({ requester: "captioning", signer: null })).toMatchObject({ subject: "order:captioning", method: "order", libraries: "*" });
        expect(OrderIdentity.of({ requester: "captioning", signer: "captioning-key" }).subject).toBe("order:captioning-key");
        expect([...OrderIdentity.of({ requester: "captioning", signer: null }).scopes].sort()).toEqual(["attachments:write", "files:read", "grants:create"]);
    });

    it("validates the orders and tells an invalid attachment from an order that cannot be answered", () => {
        const envelope = { uuid: ORDER, fired_at: "2026-12-13T10:00:00Z", request: { uuid: "0b5c7d9e-1f2a-4b3c-8d4e-5f6a7b8c9d0e" }, requester: "captioning", file: { uuid: "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a" } };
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

    it("needs the broker and the order queue in the subscriber, and nothing of the providers", () => {
        const base = { DATABASE_URL: "postgresql://u:p@db.example.org:5432/service" };

        expect(() => EnvironmentValidator.validate("subscriber", base)).toThrow(/RABBITMQ_URL/);
        expect(EnvironmentValidator.validate("subscriber", { ...base, RABBITMQ_URL: "amqp://broker.example.org" })).toMatchObject({ ORDER_QUEUE: "file-manager.orders", ORDER_PREFETCH: 16, ORDER_MAX_ATTEMPTS: 5, ORDER_RETRY_DELAY_MS: 10_000 });
    });
});
