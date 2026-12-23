import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { deliveryState, type DeliveryKind } from "@/lib/email/delivery";
import { parseDeliveryEvent, TOLERANCE_SECONDS, verifyWebhookSignature } from "@/lib/email/webhook";

const KEY = Buffer.from("unit-test-signing-key-bytes-0123456789");
const SECRET = `whsec_${KEY.toString("base64")}`;
const NOW = 1_800_000_000_000;
const ts = (offsetSeconds = 0) => String(Math.floor(NOW / 1000) + offsetSeconds);
const sign = (id: string, timestamp: string, body: string, key: Buffer = KEY) =>
  `v1,${createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64")}`;

describe("verifyWebhookSignature", () => {
  const body = JSON.stringify({ type: "email.delivered" });
  const good = () => ({ id: "msg_1", timestamp: ts(), signature: sign("msg_1", ts(), body) });

  it("accepts a correctly signed, fresh request", () => {
    expect(verifyWebhookSignature(SECRET, good(), body, NOW)).toBe(true);
  });
  it("accepts when any one of several signatures is valid (secret rotation)", () => {
    const h = { ...good(), signature: `v1,${Buffer.from("not-a-real-signature-0000000000000").toString("base64")} ${good().signature}` };
    expect(verifyWebhookSignature(SECRET, h, body, NOW)).toBe(true);
  });
  it("rejects a tampered body, id or timestamp", () => {
    expect(verifyWebhookSignature(SECRET, good(), body + " ", NOW)).toBe(false);
    expect(verifyWebhookSignature(SECRET, { ...good(), id: "msg_2" }, body, NOW)).toBe(false);
    expect(verifyWebhookSignature(SECRET, { ...good(), timestamp: ts(1) }, body, NOW)).toBe(false);
  });
  it("rejects a signature made with a different secret", () => {
    const h = { id: "msg_1", timestamp: ts(), signature: sign("msg_1", ts(), body, Buffer.from("some-other-secret")) };
    expect(verifyWebhookSignature(SECRET, h, body, NOW)).toBe(false);
  });
  it("rejects stale and far-future timestamps but allows the edge of the window", () => {
    const at = (offset: number) => ({ id: "msg_1", timestamp: ts(offset), signature: sign("msg_1", ts(offset), body) });
    expect(verifyWebhookSignature(SECRET, at(-TOLERANCE_SECONDS), body, NOW)).toBe(true);
    expect(verifyWebhookSignature(SECRET, at(-TOLERANCE_SECONDS - 2), body, NOW)).toBe(false);
    expect(verifyWebhookSignature(SECRET, at(TOLERANCE_SECONDS + 2), body, NOW)).toBe(false);
  });
  it("rejects missing, malformed or wrong-version headers and an empty secret", () => {
    expect(verifyWebhookSignature(SECRET, { id: null, timestamp: ts(), signature: good().signature }, body, NOW)).toBe(false);
    expect(verifyWebhookSignature(SECRET, { ...good(), timestamp: null }, body, NOW)).toBe(false);
    expect(verifyWebhookSignature(SECRET, { ...good(), signature: null }, body, NOW)).toBe(false);
    expect(verifyWebhookSignature(SECRET, { ...good(), timestamp: "soon" }, body, NOW)).toBe(false);
    expect(verifyWebhookSignature(SECRET, { ...good(), signature: good().signature.replace("v1,", "v2,") }, body, NOW)).toBe(false);
    expect(verifyWebhookSignature(SECRET, { ...good(), signature: "v1," }, body, NOW)).toBe(false);
    expect(verifyWebhookSignature(SECRET, { ...good(), signature: "garbage" }, body, NOW)).toBe(false);
    expect(verifyWebhookSignature("", good(), body, NOW)).toBe(false);
    expect(verifyWebhookSignature("whsec_", good(), body, NOW)).toBe(false);
  });
});

describe("parseDeliveryEvent", () => {
  const ev = (type: string, data: object = {}) => ({ type, created_at: "2026-12-23T01:02:03.456Z", data: { email_id: "re-msg-1", ...data } });

  it("maps the four tracked event types", () => {
    for (const [type, kind] of [["email.delivered", "delivered"], ["email.delivery_delayed", "delayed"], ["email.bounced", "bounced"], ["email.complained", "complained"]] as const) {
      const r = parseDeliveryEvent(ev(type));
      expect(r).toMatchObject({ status: "event", event: { kind, messageId: "re-msg-1" } });
    }
  });
  it("keeps only the bounce type, never the provider's free-text message", () => {
    const r = parseDeliveryEvent(ev("email.bounced", { bounce: { type: "Permanent", subType: "General", message: "550 someone@example.com does not exist" } }));
    expect(r).toMatchObject({ status: "event", event: { detail: "Permanent/General" } });
    expect(JSON.stringify(r)).not.toContain("someone@example.com");
  });
  it("maps failed and suppressed sends, keeping only the provider's machine code", () => {
    expect(parseDeliveryEvent(ev("email.failed", { failed: { reason: "reached_daily_quota" } }))).toMatchObject({ status: "event", event: { kind: "failed", detail: "reached_daily_quota" } });
    const s = parseDeliveryEvent(ev("email.suppressed", { suppressed: { type: "OnAccountSuppressionList", message: "Suppressed sending to someone@example.com" } }));
    expect(s).toMatchObject({ status: "event", event: { kind: "suppressed", detail: "OnAccountSuppressionList" } });
    expect(JSON.stringify(s)).not.toContain("someone@example.com");
    // Anything that is not a short code is dropped, never stored.
    expect(parseDeliveryEvent(ev("email.failed", { failed: { reason: "could not send to someone@example.com" } }))).toMatchObject({ event: { kind: "failed", detail: null } });
    expect(parseDeliveryEvent(ev("email.failed"))).toMatchObject({ event: { kind: "failed", detail: null } });
  });
  it("ignores valid events we do not track", () => {
    expect(parseDeliveryEvent(ev("email.sent"))).toEqual({ status: "ignored" });
    expect(parseDeliveryEvent(ev("email.opened"))).toEqual({ status: "ignored" });
  });
  it("parses the provider's microsecond timestamps", () => {
    const r = parseDeliveryEvent({ ...ev("email.delivered"), created_at: "2024-02-22T23:41:11.894719+00:00" });
    expect(r.status).toBe("event");
    if (r.status === "event") expect(r.event.occurredAt.toISOString()).toBe("2024-02-22T23:41:11.894Z");
  });
  it("rejects malformed payloads", () => {
    expect(parseDeliveryEvent(null)).toEqual({ status: "invalid" });
    expect(parseDeliveryEvent({ type: "email.delivered" })).toEqual({ status: "invalid" });
    expect(parseDeliveryEvent(ev("email.delivered", { email_id: "" }))).toEqual({ status: "invalid" });
    expect(parseDeliveryEvent({ ...ev("email.delivered"), created_at: "not a date" })).toEqual({ status: "invalid" });
  });
});

describe("deliveryState", () => {
  const perms = <T,>(a: T[]): T[][] => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));

  it("is null with no events", () => {
    expect(deliveryState([])).toBeNull();
  });
  it("is the same whatever order events arrive in: bounced > suppressed > failed > complained > delivered > delayed", () => {
    const cases: [DeliveryKind[], DeliveryKind][] = [
      [["delayed", "delivered"], "delivered"],
      [["delivered", "bounced"], "bounced"],
      [["delivered", "complained"], "complained"],
      [["delayed", "delivered", "complained", "bounced"], "bounced"],
      [["delivered", "failed"], "failed"],
      [["delivered", "suppressed"], "suppressed"],
      [["complained", "failed"], "failed"],
      [["failed", "suppressed"], "suppressed"],
      [["suppressed", "bounced", "delayed"], "bounced"],
    ];
    for (const [kinds, expected] of cases) for (const p of perms(kinds)) expect(deliveryState(p)).toBe(expected);
  });
});
