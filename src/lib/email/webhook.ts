import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { DeliveryKind } from "./delivery";

/** Svix (what Resend uses) rejects anything older or newer than this. Replays outside the window fail. */
export const TOLERANCE_SECONDS = 300;

export type WebhookHeaders = { id: string | null; timestamp: string | null; signature: string | null };

/**
 * Verifies a Svix-style signature: HMAC-SHA256 over `${id}.${timestamp}.${body}`, key = base64 part of the
 * `whsec_...` secret, header = space-separated `v1,<base64>` entries. Constant-time compare; any failure is false.
 */
export function verifyWebhookSignature(secret: string, h: WebhookHeaders, body: string, nowMs: number = Date.now()): boolean {
  if (!secret || !h.id || !h.timestamp || !h.signature) return false;
  const ts = Number(h.timestamp);
  if (!Number.isInteger(ts) || Math.abs(nowMs / 1000 - ts) > TOLERANCE_SECONDS) return false;

  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  if (key.length === 0) return false;
  const expected = createHmac("sha256", key).update(`${h.id}.${h.timestamp}.${body}`).digest();

  return h.signature.split(" ").some((part) => {
    const [version, sig] = part.split(",");
    if (version !== "v1" || !sig) return false;
    const given = Buffer.from(sig, "base64");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

const KIND_BY_TYPE: Record<string, DeliveryKind> = {
  "email.delivered": "delivered",
  "email.delivery_delayed": "delayed",
  "email.bounced": "bounced",
  "email.complained": "complained",
};

const eventSchema = z.object({
  type: z.string().max(100),
  created_at: z.string().max(64),
  data: z.object({
    email_id: z.string().min(1).max(200),
    bounce: z.object({ type: z.string().max(40).optional(), subType: z.string().max(40).optional() }).optional(),
  }),
});

export type DeliveryWebhookEvent = { kind: DeliveryKind; messageId: string; occurredAt: Date; detail: string | null };

/** `ignored`: a valid event we don't track (sent, opened, clicked...). `invalid`: malformed. */
export function parseDeliveryEvent(json: unknown): { status: "event"; event: DeliveryWebhookEvent } | { status: "ignored" } | { status: "invalid" } {
  const parsed = eventSchema.safeParse(json);
  if (!parsed.success) return { status: "invalid" };
  const kind = KIND_BY_TYPE[parsed.data.type];
  if (!kind) return { status: "ignored" };
  const occurredAt = new Date(parsed.data.created_at);
  if (Number.isNaN(occurredAt.getTime())) return { status: "invalid" };
  // Bounce kind only (e.g. Permanent/General). The provider's free-text message can contain addresses: never stored.
  const b = parsed.data.data.bounce;
  const detail = kind === "bounced" && b ? [b.type, b.subType].filter(Boolean).join("/") || null : null;
  return { status: "event", event: { kind, messageId: parsed.data.data.email_id, occurredAt, detail } };
}
