import { fromError, ok } from "@/lib/api/response";
import { parseIdParam, parseJsonBody } from "@/lib/api/request";
import { withAuth } from "@/lib/api/with-auth";
import { z } from "zod";
import { customerPatchSchema } from "@/lib/validation/customer";
import { getCustomer, setCustomerArchived, updateCustomer } from "@/services/customer-service";

type Params = { id: string };

export const GET = withAuth<Params>(async (_request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  try {
    return ok(await getCustomer(supabase, id.value));
  } catch (e) {
    return fromError(e);
  }
});

/** Body: any customer fields, plus `archived: boolean` to archive/restore. */
const patchWithArchive = customerPatchSchema.extend({ archived: z.boolean().optional() });

export const PATCH = withAuth<Params>(async (request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  const body = await parseJsonBody(request, patchWithArchive);
  if (!body.ok) return body.response;
  const { archived, ...fields } = body.value;
  try {
    let customer = await updateCustomer(supabase, id.value, fields);
    if (archived !== undefined) customer = await setCustomerArchived(supabase, id.value, archived);
    return ok(customer);
  } catch (e) {
    return fromError(e);
  }
});
