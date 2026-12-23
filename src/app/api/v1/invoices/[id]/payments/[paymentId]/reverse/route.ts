import { fromError, ok } from "@/lib/api/response";
import { parseIdParam, parseJsonBody } from "@/lib/api/request";
import { withAuth } from "@/lib/api/with-auth";
import { reversePaymentSchema } from "@/lib/validation/payment";
import { reversePayment } from "@/services/payment-service";

/** POST /api/v1/invoices/:id/payments/:paymentId/reverse. Body: { "reason"?: string }. Safe to repeat. */
export const POST = withAuth<{ id: string; paymentId: string }>(async (request, { supabase }, { params }) => {
  const p = await params;
  const id = parseIdParam(p.id);
  if (!id.ok) return id.response;
  const paymentId = parseIdParam(p.paymentId);
  if (!paymentId.ok) return paymentId.response;
  const body = await parseJsonBody(request, reversePaymentSchema);
  if (!body.ok) return body.response;
  try {
    return ok(await reversePayment(supabase, id.value, paymentId.value, body.value));
  } catch (e) {
    return fromError(e);
  }
});
