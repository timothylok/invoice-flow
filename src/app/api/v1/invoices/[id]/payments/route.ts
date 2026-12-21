import { fromError, ok } from "@/lib/api/response";
import { parseIdParam, parseJsonBody } from "@/lib/api/request";
import { withAuth } from "@/lib/api/with-auth";
import { paymentInputSchema } from "@/lib/validation/payment";
import { getInvoice } from "@/services/invoice-service";
import { listPayments, recordPayment } from "@/services/payment-service";

export const GET = withAuth<{ id: string }>(async (_request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  try {
    await getInvoice(supabase, id.value); // 404 for anyone but the owner
    return ok(await listPayments(supabase, id.value));
  } catch (e) {
    return fromError(e);
  }
});

/** POST /api/v1/invoices/:id/payments. Safe to repeat with the same idempotency_key. */
export const POST = withAuth<{ id: string }>(async (request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  const body = await parseJsonBody(request, paymentInputSchema);
  if (!body.ok) return body.response;
  try {
    return ok(await recordPayment(supabase, id.value, body.value), { status: 201 });
  } catch (e) {
    return fromError(e);
  }
});
