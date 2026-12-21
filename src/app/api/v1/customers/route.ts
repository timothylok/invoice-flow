import { fromError, ok } from "@/lib/api/response";
import { pageMeta, parseJsonBody, parsePagination } from "@/lib/api/request";
import { withAuth } from "@/lib/api/with-auth";
import { customerInputSchema } from "@/lib/validation/customer";
import { createCustomer, listCustomers } from "@/services/customer-service";

export const GET = withAuth(async (request, { supabase }) => {
  const sp = new URL(request.url).searchParams;
  try {
    const result = await listCustomers(supabase, {
      ...parsePagination(request),
      q: sp.get("q") ?? undefined,
      includeArchived: sp.get("archived") === "true",
    });
    return ok(result.rows, { meta: pageMeta(result) });
  } catch (e) {
    return fromError(e);
  }
});

export const POST = withAuth(async (request, { supabase }) => {
  const body = await parseJsonBody(request, customerInputSchema);
  if (!body.ok) return body.response;
  try {
    return ok(await createCustomer(supabase, body.value), { status: 201 });
  } catch (e) {
    return fromError(e);
  }
});
