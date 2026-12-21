"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { formStrings, zodFieldErrors, type FormState } from "@/lib/forms";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { customerInputSchema } from "@/lib/validation/customer";
import { createCustomer, setCustomerArchived, updateCustomer } from "@/services/customer-service";
import { DbError, ServiceError } from "@/services/errors";

function failure(e: unknown, values: Record<string, string>): FormState {
  if (e instanceof ServiceError) return { error: e.message, fieldErrors: e.fieldErrors, values };
  if (e instanceof DbError) console.error("[customers] database error", e.code);
  return { error: "We couldn't save that. Please try again.", values };
}

/** `id` is bound by the form (customerId.bind) and re-checked here; RLS is the real guard. */
export async function saveCustomer(id: string | null, _prev: FormState, formData: FormData): Promise<FormState> {
  const f = formStrings(formData);
  const parsed = customerInputSchema.safeParse({
    name: f.name ?? "",
    company_name: f.company_name,
    email: f.email,
    phone: f.phone,
    billing_address: f.billing_address,
    notes: f.notes,
  });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error.issues), values: f };
  if (id !== null && !uuidSchema.safeParse(id).success) return { error: "Customer not found.", values: f };

  let savedId: string;
  try {
    await requireUser();
    const db = await createClient();
    const saved = id === null ? await createCustomer(db, parsed.data) : await updateCustomer(db, id, parsed.data);
    savedId = saved.id;
  } catch (e) {
    return failure(e, f);
  }
  revalidatePath("/customers", "layout");
  if (id === null) redirect(`/customers/${savedId}?created=1`);
  return { notice: "Customer saved." };
}

export async function toggleArchiveCustomer(id: string, archived: boolean) {
  if (!uuidSchema.safeParse(id).success) return;
  await requireUser();
  await setCustomerArchived(await createClient(), id, archived);
  revalidatePath("/customers", "layout");
  redirect(archived ? "/customers" : `/customers/${id}`);
}
