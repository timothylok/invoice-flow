import { fromError, ok } from "@/lib/api/response";
import { parseIdParam, parseJsonBody } from "@/lib/api/request";
import { withAuth } from "@/lib/api/with-auth";
import { invoiceInputSchema } from "@/lib/validation/invoice";
import { deleteDraft, getInvoice, saveDraft } from "@/services/invoice-service";

type Params = { id: string };

export const GET = withAuth<Params>(async (_request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  try {
    return ok(await getInvoice(supabase, id.value));
  } catch (e) {
    return fromError(e);
  }
});

/** Replaces a draft (all fields and lines). Issued invoices answer 409. */
export const PUT = withAuth<Params>(async (request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  const body = await parseJsonBody(request, invoiceInputSchema);
  if (!body.ok) return body.response;
  try {
    return ok(await saveDraft(supabase, id.value, body.value));
  } catch (e) {
    return fromError(e);
  }
});

export const DELETE = withAuth<Params>(async (_request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  try {
    await deleteDraft(supabase, id.value);
    return ok({ deleted: true });
  } catch (e) {
    return fromError(e);
  }
});
