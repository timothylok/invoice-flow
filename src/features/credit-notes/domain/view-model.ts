import { buildInvoiceViewModel, type InvoiceViewModel, type ViewModelItem } from "@/features/invoices/domain";

/** The row shape this needs; structurally satisfied by the credit_notes table. */
export type ViewModelCreditNote = {
  credit_note_number: string;
  invoice_number: string;
  credit_date: string;
  reason: string;
  currency: string;
  discount_bp: number;
  tax_rate_bp: number;
  gst_registered: boolean;
  subtotal_minor: number;
  discount_minor: number;
  tax_minor: number;
  total_minor: number;
  business_snapshot: unknown;
  customer_snapshot: unknown;
};

/**
 * A credit note shares the invoice layout (so the PDF and the figures come from one place) with its own wording.
 * It shows the supplier and GST number, the customer, the credit date, the original invoice number, each credited
 * line, the amount and the GST credited, and the reason for the change. No payment request or bank details.
 * Amounts are the stored (SQL-computed) values.
 */
export function buildCreditNoteViewModel(cn: ViewModelCreditNote, items: ViewModelItem[]): InvoiceViewModel {
  const base = buildInvoiceViewModel(
    {
      ...cn,
      invoice_number: cn.credit_note_number,
      lifecycle_status: "issued",
      issue_date: cn.credit_date,
      due_date: cn.credit_date,
      amount_paid_minor: 0,
      notes: cn.reason,
      payment_instructions: null,
    },
    items,
  );
  const gst = cn.gst_registered;
  return {
    ...base,
    title: "Credit note",
    issueLabel: "Credit date",
    // The second date row of the shared layout carries the original invoice number instead.
    dueLabel: "Original invoice",
    dueDate: cn.invoice_number,
    partyLabel: "Credit to",
    amountDueLabel: null,
    notesLabel: "Reason for credit",
    paymentInstructions: null,
    bank: null,
    totals: base.totals.map((t) =>
      t.key === "total" ? { ...t, label: gst ? "Total credited (incl. GST)" : "Total credited" } : t.key === "gst" ? { ...t, label: `${t.label} credited` } : t,
    ),
  };
}
