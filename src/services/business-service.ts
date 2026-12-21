import { ServiceError, throwDb } from "./errors";
import type { Business, Db } from "./types";
import { definedOnly } from "./util";
import type { BusinessPatch } from "@/lib/validation/business";

/** The caller's business. RLS guarantees only their own row is visible. */
export async function getBusiness(db: Db): Promise<Business> {
  const { data, error } = await db.from("businesses").select("*").maybeSingle();
  throwDb(error);
  if (!data) throw new ServiceError("not_found", "Business not found.");
  return data;
}

export async function updateBusiness(db: Db, patch: BusinessPatch): Promise<Business> {
  const current = await getBusiness(db);
  const merged = { ...current, ...definedOnly(patch) };
  if (merged.gst_registered && !merged.gst_number) {
    throw new ServiceError("validation_failed", "Enter your GST number to be GST registered.", {
      gst_number: "Enter your GST number to be GST registered.",
    });
  }
  const update = { ...definedOnly(patch) };
  // Not being GST registered means no GST number should be shown on invoices.
  if (merged.gst_registered === false) update.gst_number = null;
  if (Object.keys(update).length === 0) return current;

  const { data, error } = await db.from("businesses").update(update).eq("id", current.id).select().single();
  throwDb(error);
  return data;
}
