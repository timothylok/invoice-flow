import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { calculateTotals } from "@/features/invoices/domain";
import { admin, cleanupUsers, createCustomer, createUser, nzDate, type TestUser } from "./helpers";

let a: TestUser; // GST registered
let b: TestUser; // another tenant
let custA: string;

beforeAll(async () => {
  [a, b] = await Promise.all([createUser({ gst: true }), createUser({ gst: false })]);
  custA = (await createCustomer(a, "Tāne Customer")).id;
});
afterAll(cleanupUsers);

type Line = { description: string; quantity: number; unit_price_minor: number };
const LINES: Line[] = [
  { description: "Labour", quantity: 2.5, unit_price_minor: 8500 }, // 21250
  { description: "Materials", quantity: 1.333, unit_price_minor: 999 }, // 1331.667 -> 1332
];

async function draftQuote(u: TestUser, o: { customer?: string; lines?: Line[]; issue?: string; expiry?: string; discount?: number; kind?: string } = {}) {
  const { data, error } = await u.client.rpc("save_draft_quote", {
    p_quote_id: null as unknown as string,
    p_customer_id: o.customer ?? custA,
    p_kind: o.kind ?? "quote",
    p_issue_date: o.issue ?? nzDate(),
    p_expiry_date: o.expiry ?? nzDate(14),
    p_discount_bp: o.discount ?? 0,
    p_notes: "Access via side gate",
    p_items: o.lines ?? LINES,
  });
  expect(error).toBeNull();
  return data!;
}
const issueQuote = (u: TestUser, id: string) => u.client.rpc("issue_quote", { p_quote_id: id });
const decide = (u: TestUser, id: string, d: string) => u.client.rpc("decide_quote", { p_quote_id: id, p_decision: d });
const convert = (u: TestUser, id: string) => u.client.rpc("convert_quote_to_invoice", { p_quote_id: id });
async function issued(u = a, o: Parameters<typeof draftQuote>[1] = {}) {
  const d = await draftQuote(u, o);
  const { data, error } = await issueQuote(u, d.id);
  expect(error).toBeNull();
  return data!;
}
async function accepted(u = a, o: Parameters<typeof draftQuote>[1] = {}) {
  const q = await issued(u, o);
  expect((await decide(u, q.id, "accepted")).error).toBeNull();
  return q;
}
const summary = async (id: string) => (await admin.from("quote_summaries").select("*").eq("id", id).single()).data!;

describe("quote totals", () => {
  it("are computed in SQL with the same maths as invoices and calculateTotals", async () => {
    const q = await draftQuote(a, { discount: 1250 });
    const expected = calculateTotals({
      lines: LINES.map((l) => ({ quantity_milli: Math.round(l.quantity * 1000), unit_price_minor: l.unit_price_minor })),
      discount_bp: 1250,
      tax_rate_bp: 1500,
      gst_registered: true,
    });
    expect({ s: q.subtotal_minor, d: q.discount_minor, t: q.tax_minor, total: q.total_minor, rate: q.tax_rate_bp }).toEqual({
      s: expected.subtotal_minor,
      d: expected.discount_minor,
      t: expected.tax_minor,
      total: expected.total_minor,
      rate: 1500,
    });
  });

  it("charges no GST for a business that isn't GST registered", async () => {
    const cust = (await createCustomer(b)).id;
    const q = await draftQuote(b, { customer: cust });
    expect(q.tax_minor).toBe(0);
    expect(q.total_minor).toBe(q.subtotal_minor);
  });
});

describe("issue_quote", () => {
  it("numbers quotes in their own sequence, never sharing invoice numbers", async () => {
    const u = await createUser({ gst: true });
    const cust = (await createCustomer(u)).id;
    const q1 = await issued(u, { customer: cust });
    const q2 = await issued(u, { customer: cust });
    expect([q1.quote_number, q2.quote_number]).toEqual(["QU-000001", "QU-000002"]);
    const biz = (await admin.from("businesses").select("next_invoice_number").eq("id", u.businessId).single()).data!;
    expect(biz.next_invoice_number).toBe(1);
  });

  it("gives unique, gap-free numbers under concurrency", async () => {
    const u = await createUser({ gst: true });
    const cust = (await createCustomer(u)).id;
    const drafts = await Promise.all(Array.from({ length: 10 }, () => draftQuote(u, { customer: cust })));
    const results = await Promise.all(drafts.map((d) => issueQuote(u, d.id)));
    results.forEach((r) => expect(r.error).toBeNull());
    const nums = results.map((r) => r.data!.quote_number).sort();
    expect(nums).toEqual(Array.from({ length: 10 }, (_, i) => `QU-${String(i + 1).padStart(6, "0")}`));
  });

  it("refuses an empty quote and a second finalise", async () => {
    const empty = await draftQuote(a, { lines: [] });
    expect((await issueQuote(a, empty.id)).error?.message).toBe("quote_has_no_items");
    const q = await issued();
    expect((await issueQuote(a, q.id)).error?.message).toBe("quote_not_draft");
  });

  it("snapshots the customer and leaves bank details out", async () => {
    await a.client.from("businesses").update({ bank_account_number: "12-3456-7890123-00" }).eq("id", a.businessId);
    const q = await issued();
    expect((q.customer_snapshot as Record<string, unknown>).name).toBe("Tāne Customer");
    expect(JSON.stringify(q.business_snapshot)).not.toContain("12-3456");
  });
});

describe("finalised quotes are immutable", () => {
  it("rejects edits to the quote and its lines", async () => {
    const q = await issued();
    const upd = await a.client.from("quotes").update({ notes: "changed" }).eq("id", q.id);
    expect(upd.error?.message).toBe("quote_locked");
    const ins = await a.client.from("quote_items").insert({ quote_id: q.id, description: "Extra", quantity: 1, unit_price_minor: 1 });
    expect(ins.error?.message).toBe("quote_locked");
    const save = await a.client.rpc("save_draft_quote", {
      p_quote_id: q.id, p_customer_id: custA, p_kind: "quote", p_issue_date: nzDate(), p_expiry_date: nzDate(1), p_discount_bp: 0, p_notes: "", p_items: LINES,
    });
    expect(save.error?.message).toBe("quote_not_draft");
  });

  it("can't have its status, number or totals written by the client", async () => {
    const q = await issued();
    const r = await a.client.from("quotes").update({ status: "accepted" } as never).eq("id", q.id);
    expect(r.error).not.toBeNull();
    const draft = await draftQuote(a);
    const t = await a.client.from("quotes").update({ total_minor: 1 } as never).eq("id", draft.id);
    expect(t.error).not.toBeNull();
  });

  it("can only be deleted while a draft", async () => {
    const d = await draftQuote(a);
    expect((await a.client.from("quotes").delete().eq("id", d.id).select("id")).data).toHaveLength(1);
    const q = await issued();
    expect((await a.client.from("quotes").delete().eq("id", q.id).select("id")).data).toHaveLength(0);
  });
});

describe("decide_quote", () => {
  it("accepts once; repeating the same answer is a no-op; a different answer is refused", async () => {
    const q = await issued();
    const first = await decide(a, q.id, "accepted");
    expect(first.data!.status).toBe("accepted");
    const again = await decide(a, q.id, "accepted");
    expect(again.error).toBeNull();
    expect(again.data!.decided_at).toBe(first.data!.decided_at);
    expect((await decide(a, q.id, "declined")).error?.message).toBe("quote_not_open");
  });

  it("refuses to accept an expired quote but allows declining it, and refuses drafts", async () => {
    const q = await issued(a, { issue: nzDate(-20), expiry: nzDate(-1) });
    expect((await summary(q.id)).display_status).toBe("expired");
    expect((await decide(a, q.id, "accepted")).error?.message).toBe("quote_expired");
    expect((await decide(a, q.id, "declined")).data!.status).toBe("declined");
    const d = await draftQuote(a);
    expect((await decide(a, d.id, "accepted")).error?.message).toBe("quote_not_open");
    expect((await decide(a, d.id, "maybe")).error?.message).toBe("decision_invalid");
  });

  it("a quote valid until today is still open", async () => {
    const q = await issued(a, { issue: nzDate(-5), expiry: nzDate() });
    expect((await summary(q.id)).display_status).toBe("issued");
    expect((await decide(a, q.id, "accepted")).error).toBeNull();
  });
});

describe("convert_quote_to_invoice", () => {
  it("creates one draft invoice with the same lines and totals", async () => {
    const q = await accepted(a, { discount: 500 });
    const { data: inv, error } = await convert(a, q.id);
    expect(error).toBeNull();
    expect(inv!.lifecycle_status).toBe("draft");
    expect(inv!.invoice_number).toBeNull();
    expect(inv!.customer_id).toBe(custA);
    expect({ s: inv!.subtotal_minor, d: inv!.discount_minor, t: inv!.tax_minor, total: inv!.total_minor }).toEqual({
      s: q.subtotal_minor, d: q.discount_minor, t: q.tax_minor, total: q.total_minor,
    });
    const items = (await admin.from("invoice_items").select("description, quantity, unit_price_minor").eq("invoice_id", inv!.id).order("sort_order")).data!;
    expect(items.map((i) => i.description)).toEqual(["Labour", "Materials"]);
    expect((await summary(q.id)).display_status).toBe("converted");
  });

  it("is idempotent under concurrent double-clicks: one invoice only", async () => {
    const q = await accepted();
    const results = await Promise.all(Array.from({ length: 5 }, () => convert(a, q.id)));
    results.forEach((r) => expect(r.error).toBeNull());
    expect(new Set(results.map((r) => r.data!.id)).size).toBe(1);
    const { count } = await admin.from("quotes").select("id", { count: "exact", head: true }).eq("converted_invoice_id", results[0].data!.id);
    expect(count).toBe(1);
  });

  it("refuses quotes that aren't accepted (draft, open, declined, expired)", async () => {
    const d = await draftQuote(a);
    expect((await convert(a, d.id)).error?.message).toBe("quote_not_accepted");
    const open = await issued();
    expect((await convert(a, open.id)).error?.message).toBe("quote_not_accepted");
    const declined = await issued();
    await decide(a, declined.id, "declined");
    expect((await convert(a, declined.id)).error?.message).toBe("quote_not_accepted");
    const expired = await issued(a, { issue: nzDate(-20), expiry: nzDate(-1) });
    expect((await convert(a, expired.id)).error?.message).toBe("quote_not_accepted");
  });

  it("can convert again if the draft invoice was deleted", async () => {
    const q = await accepted();
    const first = (await convert(a, q.id)).data!;
    expect((await a.client.from("invoices").delete().eq("id", first.id).select("id")).data).toHaveLength(1);
    expect((await summary(q.id)).display_status).toBe("accepted");
    const second = (await convert(a, q.id)).data!;
    expect(second.id).not.toBe(first.id);
  });
});

describe("tenant isolation", () => {
  it("another user can't see or act on a quote", async () => {
    const q = await accepted();
    expect((await b.client.from("quotes").select("id").eq("id", q.id)).data).toHaveLength(0);
    expect((await b.client.from("quote_summaries").select("id").eq("id", q.id)).data).toHaveLength(0);
    expect((await b.client.from("quote_items").select("id").eq("quote_id", q.id)).data).toHaveLength(0);
    expect((await issueQuote(b, q.id)).error?.message).toBe("quote_not_found");
    expect((await decide(b, q.id, "declined")).error?.message).toBe("quote_not_found");
    expect((await convert(b, q.id)).error?.message).toBe("quote_not_found");
    const send = await b.client.rpc("request_quote_send", { p_quote_id: q.id, p_recipient: "x@example.com", p_idempotency_key: "isolation-key-1" });
    expect(send.error?.message).toBe("quote_not_found");
    expect((await b.client.from("quotes").delete().eq("id", q.id).select("id")).data).toHaveLength(0);
  });

  it("another user can't create a quote for someone else's customer or add lines to their draft", async () => {
    const r = await b.client.rpc("save_draft_quote", {
      p_quote_id: null as unknown as string, p_customer_id: custA, p_kind: "quote", p_issue_date: nzDate(), p_expiry_date: nzDate(1), p_discount_bp: 0, p_notes: "", p_items: LINES,
    });
    expect(r.error?.message).toBe("customer_not_found");
    const d = await draftQuote(a);
    const ins = await b.client.from("quote_items").insert({ quote_id: d.id, description: "x", quantity: 1, unit_price_minor: 1 });
    expect(ins.error).not.toBeNull();
  });

  it("anonymous callers get nothing", async () => {
    const { createClient } = await import("@supabase/supabase-js");
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
    expect((await anon.from("quotes").select("id")).data ?? []).toHaveLength(0);
    expect((await anon.rpc("convert_quote_to_invoice", { p_quote_id: "00000000-0000-0000-0000-000000000000" })).error).not.toBeNull();
  });
});

describe("quote email events", () => {
  it("are idempotent per key, refused for drafts, and share the hourly limit with invoices", async () => {
    const u = await createUser({ gst: true });
    const cust = (await createCustomer(u)).id;
    const d = await draftQuote(u, { customer: cust });
    expect((await u.client.rpc("request_quote_send", { p_quote_id: d.id, p_recipient: "c@example.com", p_idempotency_key: "draft-key-123" })).error?.message).toBe("quote_not_issued");
    const q = await issued(u, { customer: cust });
    const r1 = await u.client.rpc("request_quote_send", { p_quote_id: q.id, p_recipient: "c@example.com", p_idempotency_key: "same-key-123" });
    const r2 = await u.client.rpc("request_quote_send", { p_quote_id: q.id, p_recipient: "c@example.com", p_idempotency_key: "same-key-123" });
    expect(r1.data![0].created).toBe(true);
    expect(r2.data![0].created).toBe(false);
    expect(r2.data![0].event_id).toBe(r1.data![0].event_id);
    for (let i = 0; i < 19; i++) {
      const r = await u.client.rpc("request_quote_send", { p_quote_id: q.id, p_recipient: "c@example.com", p_idempotency_key: `bulk-key-${i}` });
      expect(r.error).toBeNull();
    }
    // 20 quote emails this hour: an invoice email is now limited too.
    const inv = await u.client.from("invoices").insert({ business_id: u.businessId, customer_id: cust }).select().single();
    await u.client.from("invoice_items").insert({ invoice_id: inv.data!.id, description: "x", quantity: 1, unit_price_minor: 100 });
    expect((await u.client.rpc("issue_invoice", { p_invoice_id: inv.data!.id })).error).toBeNull();
    const limited = await u.client.rpc("request_invoice_send", { p_invoice_id: inv.data!.id, p_recipient: "c@example.com", p_idempotency_key: "invoice-key-1" });
    expect(limited.error?.message).toBe("rate_limited");
  });

  it("sent status shows once the provider accepted it", async () => {
    const q = await issued();
    const r = await a.client.rpc("request_quote_send", { p_quote_id: q.id, p_recipient: "c@example.com", p_idempotency_key: "status-key-1" });
    await a.client.rpc("finish_quote_send", { p_event_id: r.data![0].event_id, p_status: "accepted", p_provider_message_id: "m1" });
    expect((await summary(q.id)).display_status).toBe("sent");
  });
});
