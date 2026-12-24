import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deriveDisplayStatus } from "@/features/invoices/domain";
import { admin, anonClient, cleanupUsers, createDraft, createUser, issue, nzDate, type TestUser } from "./helpers";

/**
 * Credit note invariants (SQL is the source of truth):
 *  - totals use the invoice's own discount and GST, with cumulative rounding, so credits add up to the invoice exactly;
 *  - numbers are gap-free per business and never reused; a retry with the same key issues once;
 *  - the total credited never exceeds the invoice; payments are capped at total - credited - paid;
 *  - status: credited / credit owed / paid on the reduced balance; an invoice with credits can't be cancelled;
 *  - users can only read their own credit notes and can't write them directly.
 */
let a: TestUser, b: TestUser;
beforeAll(async () => {
  [a, b] = await Promise.all([createUser({ gst: true }), createUser({ gst: true })]);
});
afterAll(cleanupUsers);

type Item = { description: string; quantity: number; unit_price_minor: number };
async function issued(u: TestUser, items: Item[], discount_bp = 0) {
  const d = await createDraft(u, { items, discount_bp });
  const r = await issue(u, d.id);
  if (r.error) throw r.error;
  return r.data as { id: string; invoice_number: string; subtotal_minor: number; discount_minor: number; tax_minor: number; total_minor: number };
}
const key = () => "cn-" + crypto.randomUUID();
const credit = (u: TestUser, invoiceId: string, o: { items?: object[]; all?: boolean; reason?: string; k?: string } = {}) =>
  u.client.rpc("issue_credit_note", {
    p_invoice_id: invoiceId,
    p_reason: o.reason ?? "Returned goods",
    p_idempotency_key: o.k ?? key(),
    p_items: (o.items ?? []) as never,
    p_credit_all: o.all ?? false,
  });
const summary = async (id: string) =>
  (await admin.from("invoice_summaries").select("credited_minor,amount_paid_minor,outstanding_minor,display_status").eq("id", id).single()).data!;
const itemsOf = async (invoiceId: string) => (await admin.from("invoice_items").select("id,quantity").eq("invoice_id", invoiceId).order("sort_order")).data!;
const pay = (u: TestUser, invoiceId: string, amount: number) =>
  u.client.rpc("record_payment", { p_invoice_id: invoiceId, p_amount_minor: amount, p_payment_date: nzDate(), p_payment_method: "bank_transfer", p_idempotency_key: "pay-" + crypto.randomUUID() });

describe("credit note maths", () => {
  it("credits part of a line at the invoice's GST rate (the 4-of-40 desks example)", async () => {
    const inv = await issued(a, [{ description: "Desk", quantity: 40, unit_price_minor: 50000 }]);
    expect(inv).toMatchObject({ subtotal_minor: 2_000_000, tax_minor: 300_000, total_minor: 2_300_000 });
    const [line] = await itemsOf(inv.id);
    const r = await credit(a, inv.id, { items: [{ invoice_item_id: line.id, quantity: 4 }], reason: "4 desks returned damaged" });
    expect(r.error).toBeNull();
    expect(r.data).toMatchObject({ subtotal_minor: 200_000, discount_minor: 0, tax_minor: 30_000, total_minor: 230_000, invoice_number: inv.invoice_number, reason: "4 desks returned damaged" });
    expect(r.data!.credit_note_number).toMatch(/^CN-\d{6}$/);
    expect(await summary(inv.id)).toMatchObject({ credited_minor: 230_000, outstanding_minor: 2_070_000, display_status: "issued" });
    const lines = (await admin.from("credit_note_items").select("description,quantity,unit_price_minor,line_total_minor").eq("credit_note_id", r.data!.id)).data!;
    expect(lines).toEqual([{ description: "Desk", quantity: 4, unit_price_minor: 50000, line_total_minor: 200_000 }]);
  });

  it("cumulative rounding: three 10c credits add up exactly to a 35c invoice (separate rounding would give 36c)", async () => {
    const inv = await issued(a, [{ description: "A", quantity: 1, unit_price_minor: 10 }, { description: "B", quantity: 1, unit_price_minor: 10 }, { description: "C", quantity: 1, unit_price_minor: 10 }]);
    expect(inv.total_minor).toBe(35); // 30 + round(4.5) = 35
    const ids = await itemsOf(inv.id);
    const notes = [];
    for (const it of ids) {
      const r = await credit(a, inv.id, { items: [{ invoice_item_id: it.id, quantity: 1 }] });
      expect(r.error).toBeNull();
      notes.push(r.data!);
    }
    expect(notes.map((n) => n.tax_minor)).toEqual([2, 1, 2]); // round(1.5)=2, round(3.0)-2=1, round(4.5)-3=2
    expect(notes.reduce((s, n) => s + n.total_minor, 0)).toBe(35);
    expect(await summary(inv.id)).toMatchObject({ credited_minor: 35, outstanding_minor: 0, display_status: "credited" });
    expect((await credit(a, inv.id, { all: true })).error?.message).toBe("invoice_fully_credited");
  });

  it("applies the invoice discount to credit lines and lump sums, and a full credit reproduces the invoice to the cent", async () => {
    const inv = await issued(a, [{ description: "Work", quantity: 3, unit_price_minor: 3333 }, { description: "Parts", quantity: 1.5, unit_price_minor: 1999 }], 1000);
    const lump = await credit(a, inv.id, { items: [{ description: "Goodwill discount", unit_price_minor: 1000 }] });
    expect(lump.error).toBeNull();
    expect(lump.data).toMatchObject({ subtotal_minor: 1000, discount_minor: 100, tax_minor: 135, total_minor: 1035 });
    const rest = await credit(a, inv.id, { all: true });
    expect(rest.error).toBeNull();
    const notes = [lump.data!, rest.data!];
    for (const k of ["subtotal_minor", "discount_minor", "tax_minor", "total_minor"] as const) {
      expect(notes.reduce((s, n) => s + n[k], 0)).toBe(inv[k]);
    }
    const restLines = (await admin.from("credit_note_items").select("description,invoice_item_id").eq("credit_note_id", rest.data!.id)).data!;
    expect(restLines).toEqual([{ description: `Remaining balance of invoice ${inv.invoice_number}`, invoice_item_id: null }]);
  });

  it("a first full credit copies the invoice lines", async () => {
    const inv = await issued(a, [{ description: "Work", quantity: 2, unit_price_minor: 5000 }, { description: "Travel", quantity: 1, unit_price_minor: 1234 }]);
    const r = await credit(a, inv.id, { all: true, reason: "Invoiced the wrong customer" });
    expect(r.data).toMatchObject({ subtotal_minor: inv.subtotal_minor, tax_minor: inv.tax_minor, total_minor: inv.total_minor });
    const lines = (await admin.from("credit_note_items").select("description").eq("credit_note_id", r.data!.id).order("sort_order")).data!;
    expect(lines.map((l) => l.description)).toEqual(["Work", "Travel"]);
  });

  it("uses the invoice's GST rate even if the business changes its GST setting afterwards", async () => {
    const u = await createUser({ gst: true });
    const inv = await issued(u, [{ description: "Work", quantity: 1, unit_price_minor: 10000 }]);
    expect((await u.client.from("businesses").update({ gst_registered: false, gst_number: null }).eq("id", u.businessId)).error).toBeNull();
    const r = await credit(u, inv.id, { all: true });
    expect(r.data).toMatchObject({ tax_rate_bp: 1500, gst_registered: true, tax_minor: 1500, total_minor: 11500 });
  });
});

describe("credit note limits and numbering", () => {
  it("refuses more than the invoice, bad lines and a missing reason, and issues nothing", async () => {
    const inv = await issued(a, [{ description: "Work", quantity: 2, unit_price_minor: 5000 }]);
    const [line] = await itemsOf(inv.id);
    const before = (await admin.from("credit_notes").select("id").eq("invoice_id", inv.id)).data!.length;
    expect((await credit(a, inv.id, { items: [{ invoice_item_id: line.id, quantity: 3 }] })).error?.message).toBe("credit_quantity_invalid");
    expect((await credit(a, inv.id, { items: [{ description: "Too much", unit_price_minor: 10001 }] })).error?.message).toBe("credit_exceeds_invoice");
    expect((await credit(a, inv.id, { items: [{ description: "Zero", unit_price_minor: 0 }] })).error?.message).toBe("credit_amount_invalid");
    expect((await credit(a, inv.id, { items: [] })).error?.message).toBe("credit_items_invalid");
    expect((await credit(a, inv.id, { items: [{ invoice_item_id: crypto.randomUUID(), quantity: 1 }] })).error?.message).toBe("credit_items_invalid");
    expect((await credit(a, inv.id, { all: true, reason: "   " })).error?.message).toBe("credit_reason_required");
    expect((await admin.from("credit_notes").select("id").eq("invoice_id", inv.id)).data!.length).toBe(before);
    expect(await summary(inv.id)).toMatchObject({ credited_minor: 0 });
  });

  it("only issued invoices can be credited", async () => {
    const draft = await createDraft(a);
    expect((await credit(a, draft.id, { all: true })).error?.message).toBe("invoice_not_issued");
  });

  it("numbers are gap-free per business, and a retry or a race with the same key issues once", async () => {
    const u = await createUser({ gst: true });
    const inv = await issued(u, [{ description: "Work", quantity: 10, unit_price_minor: 1000 }]);
    const [line] = await itemsOf(inv.id);
    const k = key();
    const [x, y] = await Promise.all([
      credit(u, inv.id, { items: [{ invoice_item_id: line.id, quantity: 1 }], k }),
      credit(u, inv.id, { items: [{ invoice_item_id: line.id, quantity: 1 }], k }),
    ]);
    expect(x.data!.id).toBe(y.data!.id);
    const again = await credit(u, inv.id, { items: [{ invoice_item_id: line.id, quantity: 5 }], k });
    expect(again.data!.id).toBe(x.data!.id); // the first one stands
    await credit(u, inv.id, { items: [{ invoice_item_id: line.id, quantity: 1 }] });
    const nums = (await admin.from("credit_notes").select("credit_note_number").eq("business_id", u.businessId).order("created_at")).data!.map((r) => r.credit_note_number);
    expect(nums).toEqual(["CN-000001", "CN-000002"]);
    expect(await summary(inv.id)).toMatchObject({ credited_minor: 2300 });
  });
});

describe("credit notes with payments and status", () => {
  it("caps payments at the reduced balance, shows credit owed when overpaid, and stays consistent after a payment reversal", async () => {
    const inv = await issued(a, [{ description: "Work", quantity: 1, unit_price_minor: 10000 }]);
    expect((await pay(a, inv.id, 11500)).error).toBeNull();
    expect(await summary(inv.id)).toMatchObject({ display_status: "paid", outstanding_minor: 0 });
    const cn = await credit(a, inv.id, { items: [{ description: "Price correction", unit_price_minor: 2000 }] });
    expect(cn.data!.total_minor).toBe(2300);
    expect(await summary(inv.id)).toMatchObject({ credited_minor: 2300, outstanding_minor: -2300, display_status: "credit_owed" });
    expect((await pay(a, inv.id, 1)).error?.message).toBe("payment_exceeds_balance");

    const p = (await admin.from("payments").select("id").eq("invoice_id", inv.id).single()).data!;
    expect((await a.client.rpc("reverse_payment", { p_payment_id: p.id })).error).toBeNull();
    expect(await summary(inv.id)).toMatchObject({ amount_paid_minor: 0, outstanding_minor: 9200, display_status: "issued" });
    expect((await pay(a, inv.id, 9201)).error?.message).toBe("payment_exceeds_balance");
    expect((await pay(a, inv.id, 9200)).error).toBeNull();
    expect(await summary(inv.id)).toMatchObject({ outstanding_minor: 0, display_status: "paid" });
  });

  it("an invoice with credits can't be cancelled", async () => {
    const inv = await issued(a, [{ description: "Work", quantity: 1, unit_price_minor: 10000 }]);
    await credit(a, inv.id, { items: [{ description: "Part", unit_price_minor: 100 }] });
    expect((await a.client.rpc("cancel_invoice", { p_invoice_id: inv.id })).error?.message).toBe("invoice_has_credits");
  });

  it("a payment and a credit racing on the same invoice never leave more paid than owed", async () => {
    const inv = await issued(a, [{ description: "Work", quantity: 1, unit_price_minor: 10000 }]);
    const [p, c] = await Promise.all([pay(a, inv.id, 11500), credit(a, inv.id, { items: [{ description: "Fix", unit_price_minor: 1000 }] })]);
    expect(c.error).toBeNull();
    const s = await summary(inv.id);
    if (p.error) expect(p.error.message).toBe("payment_exceeds_balance");
    expect(s.credited_minor).toBe(1150);
    // Either the payment went first (credit owed) or it was refused (nothing paid).
    expect(s.amount_paid_minor).toBe(p.error ? 0 : 11500);
  });

  it("dashboard invoiced drops by credit notes; outstanding counts only positive balances", async () => {
    const u = await createUser({ gst: true });
    const one = await issued(u, [{ description: "One", quantity: 1, unit_price_minor: 10000 }]);
    const two = await issued(u, [{ description: "Two", quantity: 1, unit_price_minor: 10000 }]);
    await pay(u, one.id, 11500);
    await credit(u, one.id, { items: [{ description: "Fix", unit_price_minor: 2000 }] }); // one: credit owed 2300
    const m = (await u.client.rpc("dashboard_metrics", {})).data![0];
    expect(Number(m.invoiced_minor)).toBe(23000 - 2300);
    expect(Number(m.outstanding_minor)).toBe(11500); // only invoice two; the credit owed does not offset it
    expect(Number(m.outstanding_count)).toBe(1);
    void two;
  });
});

describe("credit note access", () => {
  it("another business can't credit, read or see the credit notes; nobody can write them directly", async () => {
    const inv = await issued(a, [{ description: "Work", quantity: 1, unit_price_minor: 10000 }]);
    const cn = (await credit(a, inv.id, { items: [{ description: "Fix", unit_price_minor: 100 }] })).data!;
    expect((await credit(b, inv.id, { all: true })).error?.message).toBe("invoice_not_found");
    expect((await b.client.from("credit_notes").select("id").eq("id", cn.id)).data).toEqual([]);
    expect((await b.client.from("credit_note_items").select("id").eq("credit_note_id", cn.id)).data).toEqual([]);
    expect((await anonClient().rpc("issue_credit_note", { p_invoice_id: inv.id, p_reason: "x", p_idempotency_key: key(), p_credit_all: true })).error).not.toBeNull();
    expect((await a.client.from("credit_notes").update({ total_minor: 1 }).eq("id", cn.id).select()).data ?? []).toEqual([]);
    expect((await a.client.from("credit_notes").delete().eq("id", cn.id).select()).data ?? []).toEqual([]);
    expect((await a.client.from("invoices").update({ credited_minor: 0 } as never).eq("id", inv.id)).error).not.toBeNull();
    expect((await a.client.from("businesses").update({ next_credit_note_number: 1 } as never).eq("id", a.businessId)).error).not.toBeNull();
    expect((await admin.from("credit_notes").select("total_minor").eq("id", cn.id).single()).data!.total_minor).toBe(115);
  });
});

describe("display status: TypeScript == SQL view, with credit notes", () => {
  it("agrees across due date x payments x credits", async () => {
    const u = await createUser({ gst: true });
    const today = nzDate();
    for (const dueOffset of [-3, 3]) {
      for (const paid of [0, 4000, 11500]) {
        for (const lump of [0, 2000, 10000]) {
          const d = await createDraft(u, { items: [{ description: "x", quantity: 1, unit_price_minor: 10000 }], issue_date: nzDate(-10), due_date: nzDate(dueOffset) });
          const inv = (await issue(u, d.id)).data!;
          if (paid) expect((await pay(u, inv.id, paid)).error).toBeNull();
          if (lump) expect((await credit(u, inv.id, { items: [{ description: "c", unit_price_minor: lump }] })).error).toBeNull();
          const row = (await u.client.from("invoice_summaries").select("*").eq("id", inv.id).single()).data!;
          const expected = deriveDisplayStatus(
            { lifecycle_status: row.lifecycle_status as "issued", delivery_status: row.delivery_status as "not_sent", total_minor: row.total_minor, amount_paid_minor: row.amount_paid_minor, credited_minor: row.credited_minor, due_date: row.due_date },
            today,
          );
          expect(row.display_status, `due ${dueOffset} paid ${paid} credit ${lump}`).toBe(expected);
        }
      }
    }
  }, 120_000);
});
