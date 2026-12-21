"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { formStrings, zodFieldErrors, type FormState } from "@/lib/forms";
import { requireUser } from "@/lib/auth/session";
import { parseMoneyInput } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { itemInputSchema } from "@/lib/validation/item";
import { DbError, ServiceError } from "@/services/errors";
import { createItem, updateItem } from "@/services/item-service";

function failure(e: unknown, values: Record<string, string>): FormState {
  if (e instanceof ServiceError) return { error: e.message, fieldErrors: e.fieldErrors, values };
  if (e instanceof DbError) console.error("[items] database error", e.code);
  return { error: "We couldn't save that. Please try again.", values };
}

export async function saveItem(id: string | null, _prev: FormState, formData: FormData): Promise<FormState> {
  const f = formStrings(formData);
  const price = parseMoneyInput(f.unit_price ?? "");
  const parsed = itemInputSchema.safeParse({
    name: f.name ?? "",
    description: f.description,
    unit_price_minor: price ?? Number.NaN,
    unit_type: f.unit_type,
    // New items are always active; the checkbox only exists when editing.
    active: id === null ? true : f.active === "on",
  });
  if (!parsed.success) {
    const errors = zodFieldErrors(parsed.error.issues, { unit_price_minor: "unit_price" });
    if (price === null) errors.unit_price = "Enter a price like 150 or 150.00.";
    return { fieldErrors: errors, values: f };
  }
  if (id !== null && !uuidSchema.safeParse(id).success) return { error: "Item not found.", values: f };

  try {
    await requireUser();
    const db = await createClient();
    if (id === null) await createItem(db, parsed.data);
    else await updateItem(db, id, parsed.data);
  } catch (e) {
    return failure(e, f);
  }
  revalidatePath("/items", "layout");
  if (id === null) redirect("/items?added=1");
  return { notice: "Item saved." };
}
