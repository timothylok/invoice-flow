import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { calculateTotals, deriveDisplayStatus, quantityToMilli } from "@/features/invoices/domain";
import { nzToday, addDays } from "@/lib/dates";
import { anonClient, cleanupUsers, createCustomer, createUser, nzDate, type TestUser } from "./helpers";

type Item = { description: string; quantity: number; unit_price_minor: number };

let gst: TestUser;
let plain: TestUser;
let gstCustomer: string;
let plainCustomer: string;

beforeAll(async () => {
  [gst, plain] = await Promise.all([createUser({ gst: true }), createUser({ gst: false })]);
  gstCustomer = (await createCustomer(gst)).id;
  plainCustomer = (await createCustomer(plain)).id;
});
afterAll(cleanupUsers);

const save = (u: TestUser, customerId: string, items: Item[], extra: Partial<{ id: string | null; discount_bp: number; issue: string; due: string; notes: string }> = {}) =>
  u.client.rpc("save_draft_invoice", {
    p_invoice_id: extra.id ?? null,
    p_customer_id: customerId,
    p_issue_date: extra.issue ?? nzDate(),
    p_due_date: extra.due ?? nzDate(14),
    p_discount_bp: extra.discount_bp ?? 0,
    p_notes: extra.notes ?? "",
    p_payment_instructions: "",
    p_items: items,
  });

/** Small deterministic PRNG so failures are reproducible. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("TypeScript maths == SQL maths", () => {
  const edge: { items: Item[]; discount_bp: number }[] = [
    { items: [{ description: "half cent", quantity: 0.001, unit_price_minor: 500 }], discount_bp: 0 },
    { items: [{ description: "x", quantity: 1.5, unit_price_minor: 333 }, { description: "y", quantity: 2, unit_price_minor: 12345 }], discount_bp: 1000 },
    { items: Array.from({ length: 3 }, (_, i) => ({ description: `h${i}`, quantity: 0.001, unit_price_minor: 500 })), discount_bp: 0 },
    { items: [{ description: "big", quantity: 12345.678, unit_price_minor: 99_999_999 }], discount_bp: 3333 },
    { items: [{ description: "free", quantity: 5, unit_price_minor: 0 }, { description: "paid", quantity: 1, unit_price_minor: 1 }], discount_bp: 5000 },
    { items: [{ description: "all off", quantity: 3, unit_price_minor: 1999 }], discount_bp: 10000 },
    { items: [{ description: "odd", quantity: 0.333, unit_price_minor: 1 }], discount_bp: 1 },
  ];

  const random = (n: number): { items: Item[]; discount_bp: number }[] => {
    const rnd = mulberry32(20261221);
    return Array.from({ length: n }, () => ({
      items: Array.from({ length: 1 + Math.floor(rnd() * 5) }, (_, i) => ({
        description: `line ${i}`,
        quantity: Math.max(1, Math.floor(rnd() * 20000)) / 1000,
        unit_price_minor: Math.floor(rnd() * 2_000_000),
      })),
      discount_bp: rnd() < 0.3 ? 0 : Math.floor(rnd() * 10001),
    }));
  };

  for (const [label, user, customer, registered] of [
    ["GST registered", () => gst, () => gstCustomer, true],
    ["not GST registered", () => plain, () => plainCustomer, false],
  ] as const) {
    it(`agree on ${edge.length} edge cases and 60 random invoices (${label})`, async () => {
      for (const c of [...edge, ...random(60)]) {
        const { data, error } = await save(user(), customer(), c.items, { discount_bp: c.discount_bp });
        expect(error, JSON.stringify(c)).toBeNull();
        const expected = calculateTotals({
          lines: c.items.map((i) => ({ quantity_milli: quantityToMilli(i.quantity), unit_price_minor: i.unit_price_minor })),
          discount_bp: c.discount_bp,
          tax_rate_bp: 1500,
          gst_registered: registered,
        });
        expect({
          subtotal: data.subtotal_minor,
          discount: data.discount_minor,
          tax: data.tax_minor,
          total: data.total_minor,
          rate: data.tax_rate_bp,
        }, JSON.stringify(c)).toEqual({
          subtotal: expected.subtotal_minor,
          discount: expected.discount_minor,
          tax: expected.tax_minor,
          total: expected.total_minor,
          rate: expected.tax_rate_bp,
        });
        const { data: lines } = await user().client.from("invoice_items").select("line_total_minor").eq("invoice_id", data.id).order("sort_order");
        expect(lines!.map((l) => l.line_total_minor), JSON.stringify(c)).toEqual(expected.lines);
      }
    }, 120_000);
  }

  it("issuing keeps exactly the draft's totals", async () => {
    const items = [{ description: "x", quantity: 1.5, unit_price_minor: 333 }, { description: "y", quantity: 2, unit_price_minor: 12345 }];
    const { data: draft } = await save(gst, gstCustomer, items, { discount_bp: 1000 });
    const { data: issued, error } = await gst.client.rpc("issue_invoice", { p_invoice_id: draft.id });
    expect(error).toBeNull();
    for (const k of ["subtotal_minor", "discount_minor", "tax_minor", "total_minor", "tax_rate_bp"]) {
      expect(issued[k], k).toBe(draft[k]);
    }
  });

  it("uses the business GST rate at issue time, not a stale draft rate", async () => {
    const u = await createUser({ gst: true });
    const c = (await createCustomer(u)).id;
    const { data: draft } = await save(u, c, [{ description: "x", quantity: 1, unit_price_minor: 10000 }]);
    expect(draft.tax_minor).toBe(1500);
    await u.client.from("businesses").update({ gst_rate_bp: 1000 }).eq("id", u.businessId);
    const { data: issued } = await u.client.rpc("issue_invoice", { p_invoice_id: draft.id });
    expect(issued).toMatchObject({ tax_rate_bp: 1000, tax_minor: 1000, total_minor: 11000 });
  });
});

describe("display status: TypeScript == SQL view", () => {
  it("agrees across due date x payment x delivery", async () => {
    const u = await createUser({ gst: false });
    const c = (await createCustomer(u)).id;
    const today = nzToday();
    let n = 0;
    for (const due of [addDays(today, -3), today, addDays(today, 3)]) {
      for (const paid of [0, 4000, 10000]) {
        for (const delivered of [false, true]) {
          const { data: d, error } = await save(u, c, [{ description: "x", quantity: 1, unit_price_minor: 10000 }], { issue: addDays(today, -10), due });
          expect(error).toBeNull();
          await u.client.rpc("issue_invoice", { p_invoice_id: d.id });
          if (paid) await u.client.rpc("record_payment", { p_invoice_id: d.id, p_amount_minor: paid, p_payment_date: today, p_payment_method: "cash" });
          if (delivered) {
            const s = await u.client.rpc("request_invoice_send", { p_invoice_id: d.id, p_recipient: "a@b.co", p_idempotency_key: `parity-key-${n++}-xxxx` });
            await u.client.rpc("finish_invoice_send", { p_event_id: s.data[0].event_id, p_status: "accepted", p_provider_message_id: "m" });
          }
          const { data: row } = await u.client.from("invoice_summaries").select("*").eq("id", d.id).single();
          const expected = deriveDisplayStatus(
            { lifecycle_status: row!.lifecycle_status, delivery_status: row!.delivery_status, total_minor: row!.total_minor, amount_paid_minor: row!.amount_paid_minor, due_date: row!.due_date },
            today,
          );
          expect(row!.display_status, `due ${due} paid ${paid} delivered ${delivered}`).toBe(expected);
        }
      }
    }
  }, 120_000);
});

describe("save_draft_invoice", () => {
  const one: Item[] = [{ description: "Consulting", quantity: 2, unit_price_minor: 15000 }];

  it("creates a draft with items and server-computed totals", async () => {
    const { data, error } = await save(gst, gstCustomer, one, { notes: "  thanks  " });
    expect(error).toBeNull();
    expect(data).toMatchObject({ lifecycle_status: "draft", invoice_number: null, subtotal_minor: 30000, tax_minor: 4500, total_minor: 34500, notes: "thanks", business_id: gst.businessId });
  });

  it("replaces items on update, keeping the same invoice id", async () => {
    const { data: a } = await save(gst, gstCustomer, one);
    const { data: b } = await save(gst, gstCustomer, [{ description: "New", quantity: 1, unit_price_minor: 100 }, { description: "Two", quantity: 1, unit_price_minor: 200 }], { id: a.id });
    expect(b.id).toBe(a.id);
    expect(b.subtotal_minor).toBe(300);
    const { data: items } = await gst.client.from("invoice_items").select("description, sort_order").eq("invoice_id", a.id).order("sort_order");
    expect(items).toEqual([{ description: "New", sort_order: 0 }, { description: "Two", sort_order: 1 }]);
  });

  it("is atomic: a bad item rolls back the whole update, and a failed create leaves nothing behind", async () => {
    const { data: a } = await save(gst, gstCustomer, one);
    const bad = await save(gst, gstCustomer, [{ description: "ok", quantity: 1, unit_price_minor: 1 }, { description: "bad", quantity: 0, unit_price_minor: 1 }], { id: a.id, notes: "changed" });
    expect(bad.error?.code).toBe("23514");
    const { data: still } = await gst.client.from("invoices").select("notes, subtotal_minor").eq("id", a.id).single();
    expect(still).toMatchObject({ notes: null, subtotal_minor: 30000 });
    const { data: items } = await gst.client.from("invoice_items").select("description").eq("invoice_id", a.id);
    expect(items).toEqual([{ description: "Consulting" }]);

    const before = (await gst.client.from("invoices").select("id")).data!.length;
    const failedCreate = await save(gst, gstCustomer, [{ description: "bad", quantity: -1, unit_price_minor: 1 }]);
    expect(failedCreate.error).not.toBeNull();
    expect((await gst.client.from("invoices").select("id")).data!.length).toBe(before);
  });

  it("rejects out-of-range values", async () => {
    expect((await save(gst, gstCustomer, one, { discount_bp: 10001 })).error?.code).toBe("23514");
    expect((await save(gst, gstCustomer, one, { discount_bp: -1 })).error?.code).toBe("23514");
    expect((await save(gst, gstCustomer, one, { issue: "2027-01-10", due: "2027-01-09" })).error?.code).toBe("23514");
    expect((await save(gst, gstCustomer, Array.from({ length: 101 }, (_, i) => ({ description: `i${i}`, quantity: 1, unit_price_minor: 1 })))).error?.message).toBe("too_many_items");
    expect((await save(gst, gstCustomer, "nope" as unknown as Item[])).error?.message).toBe("items_invalid");
  });

  it("allows a draft with no items (still being built) but it cannot be issued", async () => {
    const { data, error } = await save(gst, gstCustomer, []);
    expect(error).toBeNull();
    expect(data.total_minor).toBe(0);
    expect((await gst.client.rpc("issue_invoice", { p_invoice_id: data.id })).error?.message).toBe("invoice_has_no_items");
  });

  it("refuses issued invoices, other tenants' customers and invoices, and archived customers", async () => {
    const { data: d } = await save(gst, gstCustomer, one);
    await gst.client.rpc("issue_invoice", { p_invoice_id: d.id });
    expect((await save(gst, gstCustomer, one, { id: d.id })).error?.message).toBe("invoice_not_draft");

    expect((await save(gst, plainCustomer, one)).error?.message).toBe("customer_not_found");
    const { data: mine } = await save(gst, gstCustomer, one);
    expect((await save(plain, plainCustomer, one, { id: mine.id })).error?.message).toBe("invoice_not_found");
    expect((await save(gst, gstCustomer, one, { id: mine.id })).error).toBeNull();
    expect((await save(gst, "00000000-0000-0000-0000-000000000000", one)).error?.message).toBe("customer_not_found");

    const archived = await createCustomer(gst, "Archived Co");
    await gst.client.from("customers").update({ archived_at: new Date().toISOString() }).eq("id", archived.id);
    expect((await save(gst, archived.id, one)).error?.message).toBe("customer_archived");
  });

  it("lets an existing draft keep a customer who was archived later", async () => {
    const cust = await createCustomer(gst, "Soon Archived");
    const { data: d } = await save(gst, cust.id, one);
    await gst.client.from("customers").update({ archived_at: new Date().toISOString() }).eq("id", cust.id);
    expect((await save(gst, cust.id, one, { id: d.id, notes: "edited" })).error).toBeNull();
  });

  it("anonymous callers cannot execute any engine function", async () => {
    const anon = anonClient();
    for (const [fn, args] of [
      ["save_draft_invoice", { p_invoice_id: null, p_customer_id: gstCustomer, p_issue_date: nzDate(), p_due_date: nzDate(), p_discount_bp: 0, p_notes: "", p_payment_instructions: "", p_items: [] }],
      ["recalc_draft_totals", { p_invoice_id: gstCustomer }],
      ["issue_invoice", { p_invoice_id: gstCustomer }],
    ] as const) {
      const { error } = await anon.rpc(fn, args as never);
      expect(error, fn).not.toBeNull();
      expect(error!.message, fn).not.toMatch(/invoice_not_found|customer_not_found/); // blocked before the function ran
    }
  });
});
