import { fail, fromDbError, ok } from "@/lib/api/response";
import { withAuth } from "@/lib/api/with-auth";

/** The caller's business (one per user in the MVP). RLS scopes the row. */
export const GET = withAuth(async (_request, { supabase }) => {
  const { data, error } = await supabase.from("businesses").select("*").maybeSingle();
  if (error) return fromDbError(error);
  if (!data) return fail("not_found", "Business not found.");
  return ok(data);
});
