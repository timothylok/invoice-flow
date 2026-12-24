import { fromError, ok } from "@/lib/api/response";
import { parseIdParam, parseJsonBody } from "@/lib/api/request";
import { withAuth } from "@/lib/api/with-auth";
import { creditNoteInputSchema } from "@/lib/validation/credit-note";
import { getInvoice } from "@/services/invoice-service";
import { issueCreditNote, listCreditNotes } from "@/services/credit-note-service";

export const GET = withAuth<{ id: string }>(async (_request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  try {
    await getInvoice(supabase, id.value); // 404 for anyone but the owner
    return ok(await listCreditNotes(supabase, id.value));
  } catch (e) {
    return fromError(e);
  }
});

/**
 * POST /api/v1/invoices/:id/credit-notes. Issues a numbered credit note in one step (there is no draft).
 * Body: { reason, idempotency_key, credit_all?: true, items?: [{ invoice_item_id, quantity } | { description, unit_price_minor }] }.
 * Safe to repeat with the same idempotency_key.
 */
export const POST = withAuth<{ id: string }>(async (request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  const body = await parseJsonBody(request, creditNoteInputSchema);
  if (!body.ok) return body.response;
  try {
    return ok(await issueCreditNote(supabase, id.value, body.value), { status: 201 });
  } catch (e) {
    return fromError(e);
  }
});
