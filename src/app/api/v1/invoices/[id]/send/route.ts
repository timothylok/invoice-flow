import { fromError, ok } from "@/lib/api/response";
import { parseIdParam, parseJsonBody } from "@/lib/api/request";
import { withAuth } from "@/lib/api/with-auth";
import { sendInvoiceSchema } from "@/lib/validation/send";
import { sendInvoice } from "@/services/send-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/v1/invoices/:id/send. Safe to repeat with the same idempotency_key: it never sends twice. */
export const POST = withAuth<{ id: string }>(async (request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  const body = await parseJsonBody(request, sendInvoiceSchema);
  if (!body.ok) return body.response;
  try {
    return ok(await sendInvoice(supabase, id.value, body.value));
  } catch (e) {
    return fromError(e);
  }
});
