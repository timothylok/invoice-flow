import { ServiceError, throwDb } from "./errors";
import { ilikePattern } from "./search";
import type { Db, Page } from "./types";
import type { Tables } from "@/types/database";
import { quantityToMilli } from "@/features/invoices/domain";
import { addDays } from "@/lib/dates";
import type { QuoteInput } from "@/lib/validation/quote";

export type QuoteSummary = Tables<"quote_summaries">;
export type QuoteItemRow = Tables<"quote_items">;
export type QuoteDetail = { quote: QuoteSummary; items: QuoteItemRow[] };

export type QuoteListOptions = {
  q?: string;
  status?: string;
  customerId?: string;
  sort?: "newest" | "oldest" | "expiring" | "amount_high" | "amount_low" | "number";
  page?: number;
  pageSize?: number;
};

export async function listQuotes(db: Db, opts: QuoteListOptions = {}): Promise<Page<QuoteSummary>> {
  const page = opts.page ?? 1;
  const pageSize = opts.pageSize ?? 20;
  let query = db.from("quote_summaries").select("*", { count: "exact" });
  if (opts.status) query = query.eq("display_status", opts.status);
  if (opts.customerId) query = query.eq("customer_id", opts.customerId);
  if (opts.q?.trim()) {
    const p = ilikePattern(opts.q);
    if (p) query = query.or(`quote_number.ilike.${p},customer_name.ilike.${p}`);
  }
  switch (opts.sort ?? "newest") {
    case "oldest": query = query.order("issue_date", { ascending: true }).order("created_at", { ascending: true }); break;
    case "expiring": query = query.order("expiry_date", { ascending: true }).order("created_at", { ascending: false }); break;
    case "amount_high": query = query.order("total_minor", { ascending: false }); break;
    case "amount_low": query = query.order("total_minor", { ascending: true }); break;
    case "number": query = query.order("quote_number", { ascending: false, nullsFirst: true }); break;
    default: query = query.order("issue_date", { ascending: false }).order("created_at", { ascending: false });
  }
  const { data, error, count } = await query.order("id").range((page - 1) * pageSize, page * pageSize - 1);
  throwDb(error);
  return { rows: data ?? [], total: count ?? 0, page, pageSize };
}

export async function getQuote(db: Db, id: string): Promise<QuoteDetail> {
  const { data: quote, error } = await db.from("quote_summaries").select("*").eq("id", id).maybeSingle();
  throwDb(error);
  if (!quote) throw new ServiceError("not_found", "Quote not found.");
  const { data: items, error: e2 } = await db.from("quote_items").select("*").eq("quote_id", id).order("sort_order");
  throwDb(e2);
  return { quote, items: items ?? [] };
}

/** Creates (id = null) or replaces a draft quote and its lines atomically. Totals are computed in SQL. */
export async function saveDraftQuote(db: Db, id: string | null, input: QuoteInput): Promise<QuoteDetail> {
  const { data, error } = await db.rpc("save_draft_quote", {
    p_quote_id: id as string,
    p_customer_id: input.customer_id,
    p_kind: input.kind,
    p_issue_date: input.issue_date,
    p_expiry_date: input.expiry_date,
    p_discount_bp: input.discount_bp,
    p_notes: input.notes ?? "",
    p_items: input.items.map((i) => ({
      description: i.description,
      quantity: quantityToMilli(i.quantity) / 1000,
      unit_price_minor: i.unit_price_minor,
    })),
  });
  throwDb(error);
  return getQuote(db, data.id);
}

export async function issueQuote(db: Db, id: string): Promise<QuoteDetail> {
  const { error } = await db.rpc("issue_quote", { p_quote_id: id });
  throwDb(error);
  return getQuote(db, id);
}

export async function decideQuote(db: Db, id: string, decision: "accepted" | "declined"): Promise<QuoteDetail> {
  const { error } = await db.rpc("decide_quote", { p_quote_id: id, p_decision: decision });
  throwDb(error);
  return getQuote(db, id);
}

/** Returns the draft invoice made from an accepted quote. Repeats return the same invoice. */
export async function convertQuote(db: Db, id: string): Promise<{ invoice_id: string }> {
  const { data, error } = await db.rpc("convert_quote_to_invoice", { p_quote_id: id });
  throwDb(error);
  return { invoice_id: data.id };
}

/** A finalised quote can't change: copy it into a new draft (new number when finalised). */
export async function duplicateQuote(db: Db, id: string, today: string, validityDays: number): Promise<QuoteDetail> {
  const { quote, items } = await getQuote(db, id);
  return saveDraftQuote(db, null, {
    customer_id: quote.customer_id,
    kind: quote.kind === "estimate" ? "estimate" : "quote",
    issue_date: today,
    expiry_date: addDays(today, validityDays),
    discount_bp: quote.discount_bp,
    notes: quote.notes ?? undefined,
    items: items.map((i) => ({ description: i.description, quantity: quantityToMilli(i.quantity) / 1000, unit_price_minor: i.unit_price_minor })),
  });
}

/** Only drafts can be deleted (RLS enforces it). */
export async function deleteDraftQuote(db: Db, id: string): Promise<void> {
  const { data, error } = await db.from("quotes").delete().eq("id", id).select("id");
  throwDb(error);
  if (!data?.length) throw new ServiceError("not_found", "Draft not found.");
}
