import "server-only";
import { buildInvoiceViewModel } from "@/features/invoices/domain";
import { getEmailProvider, getFromAddress, EmailSendError, type EmailProvider } from "@/lib/email";
import { renderInvoiceEmail } from "@/lib/email/template";
import { renderInvoicePdf } from "@/lib/pdf/invoice-pdf";
import { loadLogoForPdf } from "@/lib/pdf/logo";
import type { SendInvoiceInput } from "@/lib/validation/send";
import { ServiceError, throwDb } from "./errors";
import { getInvoice } from "./invoice-service";
import type { Db } from "./types";
import type { Tables } from "@/types/database";

export type EmailEvent = Tables<"invoice_email_events">;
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
  const req = data?.[0];
  if (!req) throw new ServiceError("conflict", "Could not start the send.");
  if (!req.created) return { event_id: req.event_id, status: req.status as SendResult["status"], duplicate: true };

  let outcome: { ok: true; id: string } | { ok: false; error: string };
  try {
    const { vm, pdf } = await buildInvoicePdf(db, invoiceId);
    const content = renderInvoiceEmail(vm, input.message ?? null);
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

  const { error: finishError } = await db.rpc("finish_invoice_send", {
    p_event_id: req.event_id,
    p_status: outcome.ok ? "accepted" : "failed",
    p_provider_message_id: outcome.ok ? outcome.id : undefined,
    p_error: outcome.ok ? undefined : outcome.error,
  });
  throwDb(finishError);
  return { event_id: req.event_id, status: outcome.ok ? "accepted" : "failed", duplicate: false };
}

export async function listEmailEvents(db: Db, invoiceId: string): Promise<EmailEvent[]> {
  const { data, error } = await db
    .from("invoice_email_events")
    .select("*")
    .eq("invoice_id", invoiceId)
    .order("created_at", { ascending: false })
    .limit(50);
  throwDb(error);
  return data ?? [];
}
