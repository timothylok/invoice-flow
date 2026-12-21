import { fromError, ok } from "@/lib/api/response";
import { parseIdParam } from "@/lib/api/request";
import { withAuth } from "@/lib/api/with-auth";
import { issueQuote } from "@/services/quote-service";

/** POST /api/v1/quotes/:id/issue finalises a draft: allocates its number and locks it. */
export const POST = withAuth<{ id: string }>(async (_request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  try {
    return ok(await issueQuote(supabase, id.value));
  } catch (e) {
    return fromError(e);
  }
});
