import { fromError, ok } from "@/lib/api/response";
import { parseIdParam } from "@/lib/api/request";
import { withAuth } from "@/lib/api/with-auth";
import { getInvoice } from "@/services/invoice-service";
import { listEmailEvents } from "@/services/send-service";

export const GET = withAuth<{ id: string }>(async (_request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  try {
    await getInvoice(supabase, id.value); // 404 for anyone but the owner
    return ok(await listEmailEvents(supabase, id.value));
  } catch (e) {
    return fromError(e);
  }
});
