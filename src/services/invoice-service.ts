import { ServiceError, throwDb } from "./errors";
import { ilikePattern } from "./search";
import type { Db, Page } from "./types";
import type { Tables } from "@/types/database";
import { quantityToMilli } from "@/features/invoices/domain";
import type { InvoiceInput } from "@/lib/validation/invoice";

export type InvoiceSummary = Tables<"invoice_summaries">;
export type InvoiceItemRow = Tables<"invoice_items">;
export type InvoiceDetail = { invoice: InvoiceSummary; items: InvoiceItemRow[] };

export type InvoiceListOptions = {
  q?: string;
  status?: string;
  customerId?: string;
  sort?: "newest" | "oldest" | "due_soon" | "amount_high" | "amount_low" | "number";
  page?: number;
  pageSize?: number;
};

export async function listInvoices(db: Db, opts: InvoiceListOptions = {}): Promise<Page<InvoiceSummary>> {
  const page = opts.page ?? 1;
  const pageSize = opts.pageSize ?? 20;
  let query = db.from("invoice_summaries").select("*", { count: "exact" });
  if (opts.status) query = query.eq("display_status", opts.status);
  if (opts.customerId) query = query.eq("customer_id", opts.customerId);
  if (opts.q?.trim()) {
    const p = ilikePattern(opts.q);
    if (p) query = query.or(`invoice_number.ilike.${p},customer_name.ilike.${p}`);
  }
  switch (opts.sort ?? "newest") {
    case "oldest": query = query.order("issue_date", { ascending: true }).order("created_at", { ascending: true }); break;
    case "due_soon": query = query.order("due_date", { ascending: true }).order("created_at", { ascending: false }); break;
    case "amount_high": query = query.order("total_minor", { ascending: false }); break;
    case "amount_low": query = query.order("total_minor", { ascending: true }); break;
    case "number": query = query.order("invoice_number", { ascending: false, nullsFirst: true }); break;
    default: query = query.order("issue_date", { ascending: false }).order("created_at", { ascending: false });
  }
  const { data, error, count } = await query.order("id").range((page - 1) * pageSize, page * pageSize - 1);
  throwDb(error);
  return { rows: data ?? [], total: count ?? 0, page, pageSize };
}

export async function getInvoice(db: Db, id: string): Promise<InvoiceDetail> {
  const { data: invoice, error } = await db.from("invoice_summaries").select("*").eq("id", id).maybeSingle();
  throwDb(error);
  if (!invoice) throw new ServiceError("not_found", "Invoice not found.");
  const { data: items, error: e2 } = await db.from("invoice_items").select("*").eq("invoice_id", id).order("sort_order");
  throwDb(e2);
  return { invoice, items: items ?? [] };
}

/** Creates (id = null) or replaces a draft and its lines atomically. Totals are computed in SQL. */
export async function saveDraft(db: Db, id: string | null, input: InvoiceInput): Promise<InvoiceDetail> {
  const { data, error } = await db.rpc("save_draft_invoice", {
    p_invoice_id: id as string,
    p_customer_id: input.customer_id,
    p_issue_date: input.issue_date,
    p_due_date: input.due_date,
    p_discount_bp: input.discount_bp,
    p_notes: input.notes ?? "",
    p_payment_instructions: input.payment_instructions ?? "",
    p_items: input.items.map((i) => ({
      description: i.description,
      // Round-trip via thousandths so 0.1+0.2-style float noise never reaches the database.
      quantity: quantityToMilli(i.quantity) / 1000,
      unit_price_minor: i.unit_price_minor,
    })),
  });
  throwDb(error);
  return getInvoice(db, data.id);
}

export async function issueInvoice(db: Db, id: string): Promise<InvoiceDetail> {
  const { error } = await db.rpc("issue_invoice", { p_invoice_id: id });
  throwDb(error);
  return getInvoice(db, id);
}

export async function cancelInvoice(db: Db, id: string): Promise<InvoiceDetail> {
  const { error } = await db.rpc("cancel_invoice", { p_invoice_id: id });
  throwDb(error);
  return getInvoice(db, id);
}

/** Only drafts can be deleted (RLS enforces it); issued invoices are cancelled instead. */
export async function deleteDraft(db: Db, id: string): Promise<void> {
  const { data, error } = await db.from("invoices").delete().eq("id", id).select("id");
  throwDb(error);
  if (!data?.length) throw new ServiceError("not_found", "Draft not found.");
}
