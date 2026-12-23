import { fail, ok } from "@/lib/api/response";
import { parseDeliveryEvent, verifyWebhookSignature } from "@/lib/email/webhook";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 64 * 1024;

/**
 * POST /api/v1/webhooks/resend: delivery outcomes from Resend. Authenticated by signature only (no user session).
 * Safe to repeat: the provider event id is unique in the database, so a retry or replay stores nothing new.
 * Any non-2xx makes Resend retry, so only signature/format problems and real failures return one.
 */
export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret || !process.env.SUPABASE_SECRET_KEY) return fail("unavailable", "Webhook is not configured.");

  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) return fail("bad_request", "Body too large.");

  const signed = verifyWebhookSignature(
    secret,
    {
      id: request.headers.get("svix-id"),
      timestamp: request.headers.get("svix-timestamp"),
      signature: request.headers.get("svix-signature"),
    },
    body,
  );
  if (!signed) return fail("unauthorized", "Invalid signature.");

  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return fail("bad_request", "Body is not JSON.");
  }
  const parsed = parseDeliveryEvent(json);
  if (parsed.status === "invalid") return fail("validation_failed", "Unrecognised event.");
  if (parsed.status === "ignored") return ok({ result: "ignored" });

  const { event } = parsed;
  const { data, error } = await createAdminClient().rpc("record_email_delivery_event", {
    p_provider_event_id: request.headers.get("svix-id")!,
    p_provider_message_id: event.messageId,
    p_kind: event.kind,
    p_occurred_at: event.occurredAt.toISOString(),
    p_detail: event.detail ?? undefined,
  });
  if (error) {
    console.error("[webhook] record failed", error.code ?? "unknown");
    return fail("internal", "Could not record the event.");
  }
  return ok({ result: data });
}
