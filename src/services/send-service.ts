import "server-only";
import { buildInvoiceViewModel, type InvoiceViewModel } from "@/features/invoices/domain";
import { buildQuoteViewModel } from "@/features/quotes/domain";
import { getEmailProvider, getFromAddress, EmailSendError, type EmailProvider } from "@/lib/email";
import { deliveryState, type DeliveryKind } from "@/lib/email/delivery";
import { renderInvoiceEmail, renderQuoteEmail } from "@/lib/email/template";
import { renderInvoicePdf } from "@/lib/pdf/invoice-pdf";
import { loadLogoForPdf } from "@/lib/pdf/logo";
import type { SendInvoiceInput } from "@/lib/validation/send";
import { ServiceError, throwDb } from "./errors";
import { getInvoice } from "./invoice-service";
import { getQuote } from "./quote-service";
import type { Db } from "./types";
import type { Tables } from "@/types/database";

/** `delivery` is what the provider reported after accepting the message (null: nothing reported yet). */
export type EmailEvent = Tables<"invoice_email_events"> & { delivery: DeliveryKind | null };
export type QuoteEmailEvent = Tables<"quote_email_events"> & { delivery: DeliveryKind | null };
export type SendResult = { event_id: string; status: "requested" | "accepted" | "failed"; duplicate: boolean };

export function pdfFilename(number: string | null): string {
  return `${(number ?? "invoice").replace(/[^A-Za-z0-9._-]/g, "_")}.pdf`;
}

/** Builds the PDF for a non-draft invoice, reading everything through the caller's RLS-scoped client. */
export async function buildInvoicePdf(db: Db, id: string) {
  const { invoice, items } = await getInvoice(db, id);
  if (invoice.lifecycle_status === "draft") throw new ServiceError("conflict", "Issue the invoice before creating a PDF.");
  const vm = buildInvoiceViewModel(invoice, items);
  const logo = await loadLogoForPdf(db, vm.seller.logoPath);
  return { vm, invoice, pdf: await renderInvoicePdf(vm, logo) };
}

/**
 * Emails an issued invoice as a PDF attachment.
 *
 * Retry safety: `request_invoice_send` records the attempt first, keyed by (invoice, idempotency key),
 * and says whether this call created it. Only the creating call sends. Any repeat (double-click, retry
 * after a dropped response) gets the existing outcome and sends nothing. The provider is also given the
 * event id as its own Idempotency-Key. A crash between "requested" and "finished" leaves the event in
 * "requested": that key is spent, the user sends again with a new one (see KNOWN_LIMITATIONS).
 */
export async function sendInvoice(
  db: Db,
  invoiceId: string,
  input: SendInvoiceInput,
  provider: EmailProvider | null = getEmailProvider(),
): Promise<SendResult> {
  if (!provider) throw new ServiceError("unavailable", "Email sending is not set up yet.");

  const { invoice } = await getInvoice(db, invoiceId);
  if (invoice.lifecycle_status !== "issued") {
    throw new ServiceError("conflict", invoice.lifecycle_status === "cancelled" ? "A cancelled invoice cannot be sent." : "Issue the invoice before sending it.");
  }

  const { data, error } = await db.rpc("request_invoice_send", {
    p_invoice_id: invoiceId,
    p_recipient: input.recipient_email,
    p_idempotency_key: input.idempotency_key,
    p_message: input.message ?? undefined,
  });
  throwDb(error);
  return deliver(db, data?.[0], input, provider, "finish_invoice_send", async () => {
    const { vm, pdf } = await buildInvoicePdf(db, invoiceId);
    return { vm, pdf, content: renderInvoiceEmail(vm, input.message ?? null) };
  });
}

/** Emails a finalised quote/estimate. Same retry safety as sendInvoice. */
export async function sendQuote(
  db: Db,
  quoteId: string,
  input: SendInvoiceInput,
  provider: EmailProvider | null = getEmailProvider(),
): Promise<SendResult> {
  if (!provider) throw new ServiceError("unavailable", "Email sending is not set up yet.");
  const { quote } = await getQuote(db, quoteId);
  if (quote.status === "draft") throw new ServiceError("conflict", "Finalise the quote before sending it.");

  const { data, error } = await db.rpc("request_quote_send", {
    p_quote_id: quoteId,
    p_recipient: input.recipient_email,
    p_idempotency_key: input.idempotency_key,
    p_message: input.message ?? undefined,
  });
  throwDb(error);
  return deliver(db, data?.[0], input, provider, "finish_quote_send", async () => {
    const { vm, pdf } = await buildQuotePdf(db, quoteId);
    return { vm, pdf, content: renderQuoteEmail(vm, input.message ?? null) };
  });
}

/** Shared tail of a send: only the call that created the event sends; the outcome is always recorded. */
async function deliver(
  db: Db,
  req: { event_id: string; created: boolean; status: string } | undefined,
  input: SendInvoiceInput,
  provider: EmailProvider,
  finishRpc: "finish_invoice_send" | "finish_quote_send",
  prepare: () => Promise<{ vm: InvoiceViewModel; pdf: Buffer; content: { subject: string; text: string; html: string } }>,
): Promise<SendResult> {
  if (!req) throw new ServiceError("conflict", "Could not start the send.");
  if (!req.created) return { event_id: req.event_id, status: req.status as SendResult["status"], duplicate: true };

  let outcome: { ok: true; id: string } | { ok: false; error: string };
  try {
    const { vm, pdf, content } = await prepare();
    const sent = await provider.send({
      from: { name: vm.seller.name, address: getFromAddress() },
      to: input.recipient_email,
      replyTo: vm.seller.email ?? undefined,
      subject: content.subject,
      text: content.text,
      html: content.html,
      attachments: [{ filename: pdfFilename(vm.number), content: pdf }],
      idempotencyKey: req.event_id,
    });
    outcome = { ok: true, id: sent.id };
  } catch (e) {
    // Only our own sanitized provider messages are stored; anything else becomes a generic note.
    outcome = { ok: false, error: e instanceof EmailSendError ? e.message : "The email could not be prepared or sent." };
    if (!(e instanceof EmailSendError)) console.error("[send] failed", e instanceof Error ? e.name : "unknown");
  }

  const { error: finishError } = await db.rpc(finishRpc, {
    p_event_id: req.event_id,
    p_status: outcome.ok ? "accepted" : "failed",
    p_provider_message_id: outcome.ok ? outcome.id : undefined,
    p_error: outcome.ok ? undefined : outcome.error,
  });
  throwDb(finishError);
  return { event_id: req.event_id, status: outcome.ok ? "accepted" : "failed", duplicate: false };
}

/** Builds the PDF for a finalised quote/estimate, through the caller's RLS-scoped client. */
export async function buildQuotePdf(db: Db, id: string) {
  const { quote, items } = await getQuote(db, id);
  if (quote.status === "draft") throw new ServiceError("conflict", "Finalise the quote before creating a PDF.");
  const vm = buildQuoteViewModel(quote, items);
  const logo = await loadLogoForPdf(db, vm.seller.logoPath);
  return { vm, quote, pdf: await renderInvoicePdf(vm, logo) };
}

/** Adds each send's delivery state. Read through the caller's client: RLS only returns their own business's rows. */
async function withDelivery<T extends { id: string }>(
  db: Db,
  rows: T[],
  column: "invoice_email_event_id" | "quote_email_event_id",
): Promise<(T & { delivery: DeliveryKind | null })[]> {
  if (rows.length === 0) return [];
  const { data, error } = await db
    .from("email_delivery_events")
    .select("invoice_email_event_id, quote_email_event_id, kind")
    .in(column, rows.map((r) => r.id));
  throwDb(error);
  const kindsByEvent = new Map<string, DeliveryKind[]>();
  for (const d of data ?? []) {
    const id = d[column];
    if (id) kindsByEvent.set(id, [...(kindsByEvent.get(id) ?? []), d.kind as DeliveryKind]);
  }
  return rows.map((r) => ({ ...r, delivery: deliveryState(kindsByEvent.get(r.id) ?? []) }));
}

export async function listQuoteEmailEvents(db: Db, quoteId: string): Promise<QuoteEmailEvent[]> {
  const { data, error } = await db
    .from("quote_email_events")
    .select("*")
    .eq("quote_id", quoteId)
    .order("created_at", { ascending: false })
    .limit(50);
  throwDb(error);
  return withDelivery(db, data ?? [], "quote_email_event_id");
}

export async function listEmailEvents(db: Db, invoiceId: string): Promise<EmailEvent[]> {
  const { data, error } = await db
    .from("invoice_email_events")
    .select("*")
    .eq("invoice_id", invoiceId)
    .order("created_at", { ascending: false })
    .limit(50);
  throwDb(error);
  return withDelivery(db, data ?? [], "invoice_email_event_id");
}
