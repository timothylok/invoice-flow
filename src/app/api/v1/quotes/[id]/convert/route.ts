import { fromError, ok } from "@/lib/api/response";
import { parseIdParam } from "@/lib/api/request";
import { withAuth } from "@/lib/api/with-auth";
import { convertQuote } from "@/services/quote-service";

/** POST /api/v1/quotes/:id/convert makes a draft invoice from an accepted quote. Repeats return the same invoice. */
export const POST = withAuth<{ id: string }>(async (_request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  try {
    return ok(await convertQuote(supabase, id.value));
  } catch (e) {
    return fromError(e);
  }
});
