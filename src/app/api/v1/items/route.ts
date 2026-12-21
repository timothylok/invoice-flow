import { fromError, ok } from "@/lib/api/response";
import { pageMeta, parseJsonBody, parsePagination } from "@/lib/api/request";
import { withAuth } from "@/lib/api/with-auth";
import { itemInputSchema } from "@/lib/validation/item";
import { createItem, listItems } from "@/services/item-service";

export const GET = withAuth(async (request, { supabase }) => {
  const sp = new URL(request.url).searchParams;
  try {
    const result = await listItems(supabase, {
      ...parsePagination(request),
      q: sp.get("q") ?? undefined,
      includeInactive: sp.get("inactive") === "true",
    });
    return ok(result.rows, { meta: pageMeta(result) });
  } catch (e) {
    return fromError(e);
  }
});

export const POST = withAuth(async (request, { supabase }) => {
  const body = await parseJsonBody(request, itemInputSchema);
  if (!body.ok) return body.response;
  try {
    return ok(await createItem(supabase, body.value), { status: 201 });
  } catch (e) {
    return fromError(e);
  }
});
