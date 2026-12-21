import { buildInvoiceViewModel, type InvoiceViewModel, type ViewModelInvoice, type ViewModelItem } from "@/features/invoices/domain";
import { formatDate } from "@/lib/dates";
import { QUOTE_KIND_LABELS, type QuoteKind } from "./status";

export type ViewModelQuote = Omit<ViewModelInvoice, "invoice_number" | "lifecycle_status" | "due_date" | "amount_paid_minor" | "payment_instructions"> & {
  quote_number: string | null;
  kind: string;
  expiry_date: string;
};

/**
 * Quote/estimate content in the same shape as an invoice, so the PDF and detail layout are shared.
 * Amounts are the stored (SQL-computed) totals. No bank details and no "amount due": a quote doesn't ask for payment.
 */
export function buildQuoteViewModel(q: ViewModelQuote, items: ViewModelItem[]): InvoiceViewModel {
  const kind: QuoteKind = q.kind === "estimate" ? "estimate" : "quote";
  const base = buildInvoiceViewModel(
    { ...q, invoice_number: q.quote_number, lifecycle_status: "issued", due_date: q.expiry_date, amount_paid_minor: 0, payment_instructions: null },
    items,
  );
  const until = formatDate(q.expiry_date);
  return {
    ...base,
    title: QUOTE_KIND_LABELS[kind],
    issueLabel: `${QUOTE_KIND_LABELS[kind]} date`,
    dueLabel: "Valid until",
    partyLabel: "Prepared for",
    amountDueLabel: null,
    bank: null,
    paymentInstructions: null,
    terms:
      kind === "estimate"
        ? `This is an estimate, not a fixed price: the final cost may differ. Valid until ${until}.`
        : `This quote is a fixed price for the work described. Valid until ${until}.`,
  };
}
