import { fromError, ok } from "@/lib/api/response";
import { parseIdParam, parseJsonBody } from "@/lib/api/request";
import { withAuth } from "@/lib/api/with-auth";
import { quoteDecisionSchema } from "@/lib/validation/quote";
import { decideQuote } from "@/services/quote-service";

/** POST /api/v1/quotes/:id/decision {decision: "accepted" | "declined"}. Repeating the same answer is a no-op. */
export const POST = withAuth<{ id: string }>(async (request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  const body = await parseJsonBody(request, quoteDecisionSchema);
  if (!body.ok) return body.response;
  try {
    return ok(await decideQuote(supabase, id.value, body.value.decision));
  } catch (e) {
    return fromError(e);
  }
});
