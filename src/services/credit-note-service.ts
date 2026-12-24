import "server-only";
import { buildCreditNoteViewModel } from "@/features/credit-notes/domain";
import { renderInvoicePdf } from "@/lib/pdf/invoice-pdf";
import { loadLogoForPdf } from "@/lib/pdf/logo";
import type { CreditNoteInput } from "@/lib/validation/credit-note";
import type { Json, Tables } from "@/types/database";
import { ServiceError, throwDb } from "./errors";
import type { Db } from "./types";

export type CreditNote = Tables<"credit_notes">;
export type CreditNoteItem = Tables<"credit_note_items">;

/** Issues a credit note. The same idempotency key returns the original instead of issuing another. */
export async function issueCreditNote(db: Db, invoiceId: string, input: CreditNoteInput): Promise<CreditNote> {
  const { data, error } = await db.rpc("issue_credit_note", {
    p_invoice_id: invoiceId,
    p_reason: input.reason,
    p_idempotency_key: input.idempotency_key,
    p_items: (input.credit_all ? [] : (input.items ?? [])) as unknown as Json,
    p_credit_all: input.credit_all === true,
  });
  throwDb(error);
  return data;
}

export async function listCreditNotes(db: Db, invoiceId: string): Promise<CreditNote[]> {
  const { data, error } = await db.from("credit_notes").select("*").eq("invoice_id", invoiceId).order("created_at");
  throwDb(error);
  return data ?? [];
}

export async function getCreditNote(db: Db, id: string): Promise<{ creditNote: CreditNote; items: CreditNoteItem[] }> {
  const { data: creditNote, error } = await db.from("credit_notes").select("*").eq("id", id).maybeSingle();
  throwDb(error);
  if (!creditNote) throw new ServiceError("not_found", "Credit note not found.");
  const { data: items, error: e2 } = await db.from("credit_note_items").select("*").eq("credit_note_id", id).order("sort_order");
  throwDb(e2);
  return { creditNote, items: items ?? [] };
}

export function creditNotePdfFilename(number: string): string {
  return `${number.replace(/[^A-Za-z0-9._-]/g, "_")}.pdf`;
}

/** Renders the credit note PDF on demand (never stored), reading through the caller's RLS-scoped client. */
export async function buildCreditNotePdf(db: Db, id: string) {
  const { creditNote, items } = await getCreditNote(db, id);
  const vm = buildCreditNoteViewModel(creditNote, items);
  const logo = await loadLogoForPdf(db, vm.seller.logoPath);
  return { vm, creditNote, pdf: await renderInvoicePdf(vm, logo) };
}
