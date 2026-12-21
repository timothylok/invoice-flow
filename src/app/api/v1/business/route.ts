import { fromError, ok } from "@/lib/api/response";
import { parseJsonBody } from "@/lib/api/request";
import { withAuth } from "@/lib/api/with-auth";
import { businessPatchSchema } from "@/lib/validation/business";
import { getBusiness, updateBusiness } from "@/services/business-service";

/** The caller's business (one per user in the MVP). RLS scopes the row. */
export const GET = withAuth(async (_request, { supabase }) => {
  try {
    return ok(await getBusiness(supabase));
  } catch (e) {
    return fromError(e);
  }
});

export const PATCH = withAuth(async (request, { supabase }) => {
  const body = await parseJsonBody(request, businessPatchSchema);
  if (!body.ok) return body.response;
  try {
    return ok(await updateBusiness(supabase, body.value));
  } catch (e) {
    return fromError(e);
  }
});
