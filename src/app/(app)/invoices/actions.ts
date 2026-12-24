"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/forms";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { invoiceInputSchema } from "@/lib/validation/invoice";
import { paymentInputSchema, reversePaymentSchema } from "@/lib/validation/payment";
import { sendInvoiceSchema } from "@/lib/validation/send";
import { recordPayment, reversePayment } from "@/services/payment-service";
import { creditNoteInputSchema } from "@/lib/validation/credit-note";
import { issueCreditNote } from "@/services/credit-note-service";
import { sendInvoice } from "@/services/send-service";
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

export type SendInvoiceResult = {
  ok: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
  status?: "requested" | "accepted" | "failed";
  /** True when this key was already used: nothing was sent this time. */
  duplicate?: boolean;
};

/** Emails the issued invoice. Safe to repeat with the same key (see sendInvoice). */
export async function sendInvoiceAction(id: string, payload: unknown): Promise<SendInvoiceResult> {
  if (!uuidSchema.safeParse(id).success) return { ok: false, error: "Invoice not found." };
  const parsed = sendInvoiceSchema.safeParse(payload);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[i.path.join(".")] ??= i.message;
    return { ok: false, error: "Check the email address.", fieldErrors };
  }
  try {
    await requireUser();
    const r = await sendInvoice(await createClient(), id, parsed.data);
    revalidatePath(`/invoices/${id}`);
    if (r.status === "failed") return { ok: false, status: r.status, duplicate: r.duplicate, error: "The email service did not accept the message. Nothing was sent." };
    return { ok: true, status: r.status, duplicate: r.duplicate };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}

export type RecordPaymentResult = { ok: boolean; error?: string; fieldErrors?: Record<string, string> };

/** Records a payment against an issued invoice. Safe to repeat with the same key. */
export async function recordPaymentAction(id: string, payload: unknown): Promise<RecordPaymentResult> {
  if (!uuidSchema.safeParse(id).success) return { ok: false, error: "Invoice not found." };
  const parsed = paymentInputSchema.safeParse(payload);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[i.path.join(".")] ??= i.message;
    return { ok: false, error: "Check the highlighted fields.", fieldErrors };
  }
  try {
    await requireUser();
    await recordPayment(await createClient(), id, parsed.data);
  } catch (e) {
    return { ok: false, error: message(e) };
  }
  revalidatePath("/invoices", "layout");
  revalidatePath("/dashboard");
  return { ok: true };
}

/** Reverses a recorded payment (kept in the history, marked reversed). Safe to repeat. */
export async function reversePaymentAction(invoiceId: string, paymentId: string, payload: unknown): Promise<{ ok: boolean; error?: string }> {
  if (!uuidSchema.safeParse(invoiceId).success || !uuidSchema.safeParse(paymentId).success) return { ok: false, error: "Payment not found." };
  const parsed = reversePaymentSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the reason." };
  try {
    await requireUser();
    await reversePayment(await createClient(), invoiceId, paymentId, parsed.data);
  } catch (e) {
    return { ok: false, error: message(e) };
  }
  revalidatePath("/invoices", "layout");
  revalidatePath("/dashboard");
  return { ok: true };
}

export type IssueCreditNoteResult = { ok: boolean; error?: string; fieldErrors?: Record<string, string> };

/** Issues a numbered credit note against an issued invoice. Safe to repeat with the same key. */
export async function issueCreditNoteAction(invoiceId: string, payload: unknown): Promise<IssueCreditNoteResult> {
  if (!uuidSchema.safeParse(invoiceId).success) return { ok: false, error: "Invoice not found." };
  const parsed = creditNoteInputSchema.safeParse(payload);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[i.path.join(".")] ??= i.message;
    return { ok: false, error: "Check the highlighted fields.", fieldErrors };
  }
  try {
    await requireUser();
    await issueCreditNote(await createClient(), invoiceId, parsed.data);
  } catch (e) {
    return { ok: false, error: message(e) };
  }
  revalidatePath("/invoices", "layout");
  revalidatePath("/dashboard");
  return { ok: true };
}
