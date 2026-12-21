"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/forms";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { invoiceInputSchema } from "@/lib/validation/invoice";
import { DbError, ServiceError } from "@/services/errors";
import { cancelInvoice, deleteDraft, issueInvoice, saveDraft } from "@/services/invoice-service";
import { fromDbMessage } from "@/lib/api/response";

export type SaveInvoiceResult = {
  error?: string;
  /** Keyed by schema path, e.g. "customer_id", "items.0.quantity". */
  fieldErrors?: Record<string, string>;
  /** Set when the draft WAS saved but a later step (issue) failed, so a retry updates it instead of duplicating it. */
  savedId?: string;
};

function message(e: unknown): string {
  if (e instanceof ServiceError) return e.message;
  if (e instanceof DbError) {
    const known = fromDbMessage(e.message);
    if (known) return known;
    console.error("[invoices] database error", e.code);
  }
  return "We couldn't save that. Please try again.";
}

/**
 * Saves a draft (id = null creates it) and optionally issues it. On success this redirects, so a
 * double-click or a retry can't create a second invoice: the client keeps `savedId` after a partial failure.
 */
export async function saveInvoiceAction(id: string | null, payload: unknown, intent: "draft" | "issue"): Promise<SaveInvoiceResult> {
  if (id !== null && !uuidSchema.safeParse(id).success) return { error: "Invoice not found." };
  const parsed = invoiceInputSchema.safeParse(payload);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[i.path.join(".")] ??= i.message;
    return { error: "Check the highlighted fields.", fieldErrors };
  }
  let savedId = id;
  try {
    await requireUser();
    const db = await createClient();
    savedId = (await saveDraft(db, id, parsed.data)).invoice.id;
    if (intent === "issue") await issueInvoice(db, savedId);
  } catch (e) {
    return { error: message(e), savedId: savedId ?? undefined };
  }
  revalidatePath("/invoices", "layout");
  revalidatePath("/dashboard");
  redirect(`/invoices/${savedId}?${intent === "issue" ? "issued" : "saved"}=1`);
}

export async function issueInvoiceAction(id: string): Promise<FormState> {
  if (!uuidSchema.safeParse(id).success) return { error: "Invoice not found." };
  try {
    await requireUser();
    await issueInvoice(await createClient(), id);
  } catch (e) {
    return { error: message(e) };
  }
  revalidatePath("/invoices", "layout");
  revalidatePath("/dashboard");
  redirect(`/invoices/${id}?issued=1`);
}

export async function cancelInvoiceAction(id: string): Promise<FormState> {
  if (!uuidSchema.safeParse(id).success) return { error: "Invoice not found." };
  try {
    await requireUser();
    await cancelInvoice(await createClient(), id);
  } catch (e) {
    return { error: message(e) };
  }
  revalidatePath("/invoices", "layout");
  revalidatePath("/dashboard");
  redirect(`/invoices/${id}?cancelled=1`);
}

export async function deleteDraftAction(id: string): Promise<FormState> {
  if (!uuidSchema.safeParse(id).success) return { error: "Draft not found." };
  try {
    await requireUser();
    await deleteDraft(await createClient(), id);
  } catch (e) {
    return { error: message(e) };
  }
  revalidatePath("/invoices", "layout");
  revalidatePath("/dashboard");
  redirect("/invoices?deleted=1");
}
