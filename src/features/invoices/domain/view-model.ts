import { formatMoney } from "@/lib/money";
import { bpToPercentInput } from "@/lib/money/percent";
import { formatDate } from "@/lib/dates";
import { milliToQuantityString, quantityToMilli } from "./quantity";

/** The row shapes this needs; structurally satisfied by the database rows. */
export type ViewModelInvoice = {
  invoice_number: string | null;
  lifecycle_status: string;
  currency: string;
  issue_date: string;
  due_date: string;
  discount_bp: number;
  tax_rate_bp: number;
  gst_registered: boolean;
  subtotal_minor: number;
  discount_minor: number;
  tax_minor: number;
  total_minor: number;
  amount_paid_minor: number;
  /** Total of credit notes against this invoice (0 for quotes). */
  credited_minor?: number;
  notes: string | null;
  payment_instructions: string | null;
  customer_name?: string | null;
  business_snapshot: unknown;
  customer_snapshot: unknown;
};
export type ViewModelItem = { description: string; quantity: number; unit_price_minor: number; line_total_minor: number };

type Snap = Record<string, string | boolean | null | undefined>;
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export type TotalRow = { key: string; label: string; value: string; emphasis?: boolean; muted?: boolean };

export type InvoiceViewModel = {
  /** Document heading and labels: lets quotes/estimates share the PDF and detail layout. */
  title: string;
  issueLabel: string;
  dueLabel: string;
  partyLabel: string;
  /** Null hides the "Amount due" line (quotes don't ask for payment). */
  amountDueLabel: string | null;
  terms: string | null;
  number: string | null;
  cancelled: boolean;
  issueDate: string;
  dueDate: string;
  seller: {
    name: string;
    contactPerson: string | null;
    email: string | null;
    phone: string | null;
    address: string | null;
    website: string | null;
    gstNumber: string | null;
    logoPath: string | null;
  };
  buyer: { name: string; companyName: string | null; email: string | null; phone: string | null; address: string | null };
  lines: { description: string; quantity: string; unitPrice: string; total: string }[];
  totals: TotalRow[];
  amountDue: string;
  notes: string | null;
  notesLabel: string;
  paymentInstructions: string | null;
  bank: { accountName: string | null; accountNumber: string } | null;
};

/**
 * The one description of an invoice's content. The on-screen detail page, the PDF and the email
 * all read this, so a figure can never differ between them. Pure: no I/O.
 * Amounts come from the stored (SQL-computed) totals, never recomputed here.
 */
export function buildInvoiceViewModel(inv: ViewModelInvoice, items: ViewModelItem[]): InvoiceViewModel {
  const biz = (inv.business_snapshot as Snap | null) ?? {};
  const cust = (inv.customer_snapshot as Snap | null) ?? {};
  const money = (n: number) => formatMoney(n, inv.currency);
  const gst = inv.gst_registered;

  const totals: TotalRow[] = [{ key: "subtotal", label: gst ? "Subtotal (excl. GST)" : "Subtotal", value: money(inv.subtotal_minor) }];
  if (inv.discount_minor > 0) {
    totals.push({ key: "discount", label: `Discount (${bpToPercentInput(inv.discount_bp)}%)`, value: `-${money(inv.discount_minor)}` });
  }
  if (gst) totals.push({ key: "gst", label: `GST ${bpToPercentInput(inv.tax_rate_bp)}%`, value: money(inv.tax_minor) });
  totals.push({ key: "total", label: gst ? "Total (incl. GST)" : "Total", value: money(inv.total_minor), emphasis: true });
  const credited = inv.credited_minor ?? 0;
  if (credited > 0) totals.push({ key: "credited", label: "Credited", value: `-${money(credited)}`, muted: true });
  if (inv.amount_paid_minor > 0) totals.push({ key: "paid", label: "Paid", value: `-${money(inv.amount_paid_minor)}`, muted: true });

  const cancelled = inv.lifecycle_status === "cancelled";
  const outstanding = cancelled ? 0 : inv.total_minor - credited - inv.amount_paid_minor;
  const accountNumber = text(biz.bank_account_number);

  return {
    title: "Invoice",
    issueLabel: "Issue date",
    dueLabel: "Due date",
    partyLabel: "Bill to",
    amountDueLabel: outstanding < 0 ? "Credit owed to customer" : "Amount due",
    terms: null,
    number: inv.invoice_number,
    cancelled,
    issueDate: formatDate(inv.issue_date),
    dueDate: formatDate(inv.due_date),
    seller: {
      name: text(biz.name) ?? "Business",
      contactPerson: text(biz.contact_person),
      email: text(biz.email),
      phone: text(biz.phone),
      address: text(biz.address),
      website: text(biz.website),
      gstNumber: gst ? text(biz.gst_number) : null,
      logoPath: text(biz.logo_path),
    },
    buyer: {
      name: text(cust.name) ?? inv.customer_name ?? "Customer",
      companyName: text(cust.company_name),
      email: text(cust.email),
      phone: text(cust.phone),
      address: text(cust.billing_address),
    },
    lines: items.map((i) => ({
      description: i.description,
      quantity: milliToQuantityString(quantityToMilli(i.quantity)),
      unitPrice: money(i.unit_price_minor),
      total: money(i.line_total_minor),
    })),
    totals,
    amountDue: money(Math.abs(outstanding)),
    notes: text(inv.notes),
    notesLabel: "Notes",
    paymentInstructions: text(inv.payment_instructions),
    bank: accountNumber ? { accountName: text(biz.bank_account_name), accountNumber } : null,
  };
}
