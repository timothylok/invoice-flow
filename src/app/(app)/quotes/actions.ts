"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/forms";
import { requireUser } from "@/lib/auth/session";
import { nzToday } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { quoteInputSchema } from "@/lib/validation/quote";
import { sendInvoiceSchema } from "@/lib/validation/send";
import { fromDbMessage } from "@/lib/api/response";
import { getBusiness } from "@/services/business-service";
import { DbError, ServiceError } from "@/services/errors";
import { convertQuote, decideQuote, deleteDraftQuote, duplicateQuote, issueQuote, saveDraftQuote } from "@/services/quote-service";
import { sendQuote } from "@/services/send-service";
import type { SaveInvoiceResult, SendInvoiceResult } from "../invoices/actions";

function message(e: unknown): string {
  if (e instanceof ServiceError) return e.message;
  if (e instanceof DbError) {
    const known = fromDbMessage(e.message);
    if (known) return known;
    console.error("[quotes] database error", e.code);
  }
  return "We couldn't save that. Please try again.";
}

function refresh() {
  revalidatePath("/quotes", "layout");
}

/** Saves a draft quote (id = null creates it) and optionally finalises it. Redirects on success. */
export async function saveQuoteAction(id: string | null, payload: unknown, intent: "draft" | "issue"): Promise<SaveInvoiceResult> {
  if (id !== null && !uuidSchema.safeParse(id).success) return { error: "Quote not found." };
  const parsed = quoteInputSchema.safeParse(payload);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[i.path.join(".")] ??= i.message;
    return { error: "Check the highlighted fields.", fieldErrors };
  }
  let savedId = id;
  try {
    await requireUser();
    const db = await createClient();
    savedId = (await saveDraftQuote(db, id, parsed.data)).quote.id;
    if (intent === "issue") await issueQuote(db, savedId);
  } catch (e) {
    return { error: message(e), savedId: savedId ?? undefined };
  }
  refresh();
  redirect(`/quotes/${savedId}?${intent === "issue" ? "issued" : "saved"}=1`);
}

async function run(id: string, fn: (db: Awaited<ReturnType<typeof createClient>>) => Promise<string>): Promise<FormState> {
  if (!uuidSchema.safeParse(id).success) return { error: "Quote not found." };
  let to: string;
  try {
    await requireUser();
    to = await fn(await createClient());
  } catch (e) {
    return { error: message(e) };
  }
  refresh();
  redirect(to);
}

export async function issueQuoteAction(id: string): Promise<FormState> {
  return run(id, async (db) => (await issueQuote(db, id), `/quotes/${id}?issued=1`));
}

export async function deleteDraftQuoteAction(id: string): Promise<FormState> {
  return run(id, async (db) => (await deleteDraftQuote(db, id), "/quotes?deleted=1"));
}

export async function acceptQuoteAction(id: string): Promise<FormState> {
  return run(id, async (db) => (await decideQuote(db, id, "accepted"), `/quotes/${id}?accepted=1`));
}

export async function declineQuoteAction(id: string): Promise<FormState> {
  return run(id, async (db) => (await decideQuote(db, id, "declined"), `/quotes/${id}?declined=1`));
}

/** Idempotent: a double-click lands on the same draft invoice. */
export async function convertQuoteAction(id: string): Promise<FormState> {
  return run(id, async (db) => {
    const { invoice_id } = await convertQuote(db, id);
    revalidatePath("/invoices", "layout");
    return `/invoices/${invoice_id}?from_quote=1`;
  });
}

export async function duplicateQuoteAction(id: string): Promise<FormState> {
  return run(id, async (db) => {
    const business = await getBusiness(db);
    const copy = await duplicateQuote(db, id, nzToday(), business.default_quote_validity_days);
    return `/quotes/${copy.quote.id}/edit`;
  });
}

/** Emails the finalised quote. Safe to repeat with the same key. */
export async function sendQuoteAction(id: string, payload: unknown): Promise<SendInvoiceResult> {
  if (!uuidSchema.safeParse(id).success) return { ok: false, error: "Quote not found." };
  const parsed = sendInvoiceSchema.safeParse(payload);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[i.path.join(".")] ??= i.message;
    return { ok: false, error: "Check the email address.", fieldErrors };
  }
  try {
    await requireUser();
    const r = await sendQuote(await createClient(), id, parsed.data);
    revalidatePath(`/quotes/${id}`);
    if (r.status === "failed") return { ok: false, status: r.status, duplicate: r.duplicate, error: "The email service did not accept the message. Nothing was sent." };
    return { ok: true, status: r.status, duplicate: r.duplicate };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}
