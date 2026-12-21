import { fromError, ok } from "@/lib/api/response";
import { parseIdParam, parseJsonBody } from "@/lib/api/request";
import { withAuth } from "@/lib/api/with-auth";
import { itemPatchSchema } from "@/lib/validation/item";
import { getItem, updateItem } from "@/services/item-service";

type Params = { id: string };

export const GET = withAuth<Params>(async (_request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  try {
    return ok(await getItem(supabase, id.value));
  } catch (e) {
    return fromError(e);
  }
});

export const PATCH = withAuth<Params>(async (request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  const body = await parseJsonBody(request, itemPatchSchema);
  if (!body.ok) return body.response;
  try {
    return ok(await updateItem(supabase, id.value, body.value));
  } catch (e) {
    return fromError(e);
  }
});
