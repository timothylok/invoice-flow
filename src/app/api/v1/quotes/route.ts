import { fromError, ok, validationFailed } from "@/lib/api/response";
import { pageMeta, parseJsonBody, parsePagination } from "@/lib/api/request";
import { withAuth } from "@/lib/api/with-auth";
import { quoteInputSchema, quoteListQuerySchema } from "@/lib/validation/quote";
import { listQuotes, saveDraftQuote } from "@/services/quote-service";

export const GET = withAuth(async (request, { supabase }) => {
  const sp = new URL(request.url).searchParams;
  const q = quoteListQuerySchema.safeParse({
    q: sp.get("q") ?? undefined,
    status: sp.get("status") ?? undefined,
    customer_id: sp.get("customer_id") ?? undefined,
    sort: sp.get("sort") ?? undefined,
  });
  if (!q.success) return validationFailed(q.error);
  try {
    const result = await listQuotes(supabase, { ...parsePagination(request), q: q.data.q, status: q.data.status, customerId: q.data.customer_id, sort: q.data.sort });
    return ok(result.rows, { meta: pageMeta(result) });
  } catch (e) {
    return fromError(e);
  }
});

export const POST = withAuth(async (request, { supabase }) => {
  const body = await parseJsonBody(request, quoteInputSchema);
  if (!body.ok) return body.response;
  try {
    return ok(await saveDraftQuote(supabase, null, body.value), { status: 201 });
  } catch (e) {
    return fromError(e);
  }
});
