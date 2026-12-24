import { fromError, ok } from "@/lib/api/response";
import { parseIdParam } from "@/lib/api/request";
import { withAuth } from "@/lib/api/with-auth";
import { getCreditNote } from "@/services/credit-note-service";

export const GET = withAuth<{ id: string }>(async (_request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  try {
    return ok(await getCreditNote(supabase, id.value));
  } catch (e) {
    return fromError(e);
  }
});
