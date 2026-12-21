import { fromError, ok } from "@/lib/api/response";
import { parseIdParam, parseJsonBody } from "@/lib/api/request";
import { withAuth } from "@/lib/api/with-auth";
import { quoteInputSchema } from "@/lib/validation/quote";
import { deleteDraftQuote, getQuote, saveDraftQuote } from "@/services/quote-service";

type Params = { id: string };

export const GET = withAuth<Params>(async (_request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  try {
    return ok(await getQuote(supabase, id.value));
  } catch (e) {
    return fromError(e);
  }
});

/** Replaces a draft quote (all fields and lines). Finalised quotes answer 409. */
export const PUT = withAuth<Params>(async (request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  const body = await parseJsonBody(request, quoteInputSchema);
  if (!body.ok) return body.response;
  try {
    return ok(await saveDraftQuote(supabase, id.value, body.value));
  } catch (e) {
    return fromError(e);
  }
});

export const DELETE = withAuth<Params>(async (_request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  try {
    await deleteDraftQuote(supabase, id.value);
    return ok({ deleted: true });
  } catch (e) {
    return fromError(e);
  }
});
