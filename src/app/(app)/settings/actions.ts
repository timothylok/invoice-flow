"use server";

import { revalidatePath } from "next/cache";
import { formStrings, zodFieldErrors, type FormState } from "@/lib/forms";
import { MAX_LOGO_BYTES, sniffLogo } from "@/lib/images";
import { parsePercentInput } from "@/lib/money/percent";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { businessProfileSchema, invoicingSettingsSchema } from "@/lib/validation/business";
import { getBusiness, updateBusiness } from "@/services/business-service";
import { DbError, ServiceError } from "@/services/errors";

const GENERIC = "We couldn't save your changes. Please try again.";

async function context() {
  await requireUser();
  return createClient();
}

function failure(e: unknown, values?: Record<string, string>): FormState {
  if (e instanceof ServiceError) return { error: e.message, fieldErrors: e.fieldErrors, values };
  if (e instanceof DbError) console.error("[settings] database error", e.code);
  return { error: GENERIC, values };
}

export async function saveBusinessProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const f = formStrings(formData);
  const parsed = businessProfileSchema.safeParse({
    name: f.name ?? "",
    contact_person: f.contact_person,
    email: f.email,
    phone: f.phone,
    address: f.address,
    website: f.website,
    gst_registered: f.gst_registered === "on",
    gst_number: f.gst_number,
  });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error.issues), values: f };
  try {
    await updateBusiness(await context(), parsed.data);
  } catch (e) {
    return failure(e, f);
  }
  revalidatePath("/settings", "layout");
  return { notice: "Business details saved." };
}

export async function saveInvoicingSettings(_prev: FormState, formData: FormData): Promise<FormState> {
  const f = formStrings(formData);
  const rateBp = parsePercentInput(f.gst_rate ?? "");
  const parsed = invoicingSettingsSchema.safeParse({
    currency: f.currency,
    gst_rate_bp: rateBp ?? Number.NaN,
    bank_account_name: f.bank_account_name,
    bank_account_number: f.bank_account_number,
    payment_instructions: f.payment_instructions,
    invoice_prefix: f.invoice_prefix ?? "",
    default_payment_terms: f.default_payment_terms?.trim() === "" ? Number.NaN : Number(f.default_payment_terms),
    quote_prefix: f.quote_prefix ?? "",
    default_quote_validity_days: f.default_quote_validity_days?.trim() === "" ? Number.NaN : Number(f.default_quote_validity_days),
  });
  if (!parsed.success) {
    const errors = zodFieldErrors(parsed.error.issues, { gst_rate_bp: "gst_rate" });
    if (rateBp === null) errors.gst_rate = "Enter a rate between 0 and 100, like 15.";
    return { fieldErrors: errors, values: f };
  }
  try {
    await updateBusiness(await context(), parsed.data);
  } catch (e) {
    return failure(e, f);
  }
  revalidatePath("/settings", "layout");
  return { notice: "Invoicing settings saved." };
}

export async function uploadLogo(_prev: FormState, formData: FormData): Promise<FormState> {
  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose an image to upload." };
  if (file.size > MAX_LOGO_BYTES) return { error: "That image is over 1 MB. Choose a smaller one." };

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffLogo(bytes);
  if (!kind) return { error: "Use a PNG, JPEG or WebP image." };

  try {
    const db = await context();
    const business = await getBusiness(db);
    const path = `${business.id}/logo`;
    const { error } = await db.storage.from("business-logos").upload(path, bytes, { contentType: kind.mime, upsert: true });
    if (error) {
      console.error("[settings] logo upload failed");
      return { error: "We couldn't upload that image. Please try again." };
    }
    const { error: updateError } = await db.from("businesses").update({ logo_path: path }).eq("id", business.id);
    if (updateError) return { error: GENERIC };
  } catch (e) {
    return failure(e);
  }
  revalidatePath("/settings", "layout");
  return { notice: "Logo updated." };
}

export async function removeLogo(): Promise<FormState> {
  try {
    const db = await context();
    const business = await getBusiness(db);
    if (business.logo_path) await db.storage.from("business-logos").remove([business.logo_path]);
    await db.from("businesses").update({ logo_path: null }).eq("id", business.id);
  } catch (e) {
    return failure(e);
  }
  revalidatePath("/settings", "layout");
  return { notice: "Logo removed." };
}
