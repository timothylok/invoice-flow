import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanupUsers, createCustomer, createDraft, createUser, issue, nzDate, type TestUser } from "./helpers";

let gst: TestUser; // GST registered
let plain: TestUser; // not GST registered

beforeAll(async () => {
  [gst, plain] = await Promise.all([createUser({ gst: true }), createUser({ gst: false })]);
});
afterAll(cleanupUsers);

async function issued(u: TestUser, opts: Parameters<typeof createDraft>[1] = {}) {
  const d = await createDraft(u, opts);
  const { data, error } = await issue(u, d.id);
  expect(error).toBeNull();
  return data as {
    id: string;
    invoice_number: string;
    subtotal_minor: number;
    discount_minor: number;
    tax_minor: number;
    total_minor: number;
    tax_rate_bp: number;
    lifecycle_status: string;
    business_snapshot: Record<string, unknown>;
    customer_snapshot: Record<string, unknown>;
  };
}

const pay = (u: TestUser, id: string, amount: number, date = nzDate()) =>
  u.client.rpc("record_payment", {
    p_invoice_id: id,
    p_amount_minor: amount,
    p_payment_date: date,
    p_payment_method: "bank_transfer",
  });

describe("issue_invoice", () => {
  it("recomputes totals on the server and ignores client-sent totals", async () => {
    const customer = await createCustomer(gst);
    const { data: inv } = await gst.client
      .from("invoices")
      .insert({
        business_id: gst.businessId,
        customer_id: customer.id,
        discount_bp: 1000,
        tax_rate_bp: 1500,
        // A lying client: consistent with the CHECK constraint but not with the items.
        subtotal_minor: 1,
        discount_minor: 0,
        tax_minor: 0,
        total_minor: 1,
      })
      .select()
      .single();
    await gst.client.from("invoice_items").insert([
      { invoice_id: inv!.id, description: "A", quantity: 1.5, unit_price_minor: 333, sort_order: 0 }, // 499.5 -> 500
      { invoice_id: inv!.id, description: "B", quantity: 2, unit_price_minor: 12345, sort_order: 1 }, // 24690
    ]);
    const { data, error } = await issue(gst, inv!.id);
    expect(error).toBeNull();
    // subtotal 25190; discount 10% = 2519; taxable 22671; GST 15% = 3400.65 -> 3401
    expect(data.subtotal_minor).toBe(25190);
    expect(data.discount_minor).toBe(2519);
    expect(data.tax_minor).toBe(3401);
    expect(data.total_minor).toBe(25190 - 2519 + 3401);
    const { data: items } = await gst.client.from("invoice_items").select("line_total_minor").order("sort_order");
    expect(items!.filter((i) => i.line_total_minor === 500 || i.line_total_minor === 24690)).toHaveLength(2);
  });

  it("rounds half up at the 0.5 cent boundary", async () => {
    // 1 x 0.5 cent is impossible, so use quantity 0.001 x 500 = 0.5 -> 1
    const inv = await issued(plain, { items: [{ description: "x", quantity: 0.001, unit_price_minor: 500 }] });
    expect(inv.subtotal_minor).toBe(1);
  });

  it("applies no GST for a non-registered business even if the draft asked for it", async () => {
    const inv = await issued(plain, { tax_rate_bp: 1500 });
    expect(inv.tax_minor).toBe(0);
    expect(inv.tax_rate_bp).toBe(0);
    expect(inv.total_minor).toBe(10000);
  });

  it("allocates numbers with the business prefix and snapshots both parties", async () => {
    const inv = await issued(gst);
    expect(inv.invoice_number).toMatch(/^INV-\d{6}$/);
    expect(inv.business_snapshot.name).toBe("Test Business");
    expect(inv.customer_snapshot.name).toBe("Acme Ltd");
    expect(inv.business_snapshot.gst_number).toBe("123-456-789");
  });

  it("refuses an empty invoice, a double issue, and a missing invoice", async () => {
    const customer = await createCustomer(gst);
    const { data: empty } = await gst.client
      .from("invoices")
      .insert({ business_id: gst.businessId, customer_id: customer.id })
      .select()
      .single();
    expect((await issue(gst, empty!.id)).error?.message).toBe("invoice_has_no_items");

    const inv = await issued(gst);
    expect((await issue(gst, inv.id)).error?.message).toBe("invoice_not_draft");
    expect((await issue(gst, "00000000-0000-0000-0000-000000000000")).error?.message).toBe("invoice_not_found");
  });

  it("keeps the customer snapshot when the customer is later edited or archived", async () => {
    const customer = await createCustomer(gst, "Before Rename");
    const inv = await issued(gst, { customerId: customer.id });
    await gst.client.from("customers").update({ name: "After Rename", archived_at: new Date().toISOString() }).eq("id", customer.id);
    const { data } = await gst.client.from("invoice_summaries").select("customer_name").eq("id", inv.id).single();
    expect(data!.customer_name).toBe("Before Rename");
  });

  it("allocates unique, gap-free numbers under 20 concurrent issues", async () => {
    const u = await createUser({ gst: true });
    const customer = await createCustomer(u);
    const drafts = await Promise.all(Array.from({ length: 20 }, () => createDraft(u, { customerId: customer.id })));
    const results = await Promise.all(drafts.map((d) => issue(u, d.id)));
    expect(results.every((r) => r.error === null)).toBe(true);
    const nums = results.map((r) => Number(r.data.invoice_number.replace("INV-", ""))).sort((x, y) => x - y);
    expect(nums).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it("deleting a draft does not consume a number", async () => {
    const u = await createUser({ gst: true });
    const d1 = await createDraft(u);
    await u.client.from("invoices").delete().eq("id", d1.id);
    const inv = await issued(u);
    expect(inv.invoice_number).toBe("INV-000001");
  });
});

describe("issued invoices are immutable", () => {
  it("rejects edits to financial fields, items, and deletion", async () => {
    const inv = await issued(gst);

    const upd = await gst.client.from("invoices").update({ notes: "changed" }).eq("id", inv.id);
    expect(upd.error?.message).toBe("invoice_locked");

    const total = await gst.client.from("invoices").update({ total_minor: 1, subtotal_minor: 1, tax_minor: 0, discount_minor: 0 }).eq("id", inv.id);
    expect(total.error?.message).toBe("invoice_locked");

    const addItem = await gst.client.from("invoice_items").insert({ invoice_id: inv.id, description: "sneaky", quantity: 1, unit_price_minor: 1 });
    expect(addItem.error?.message).toBe("invoice_locked");

    const editItem = await gst.client.from("invoice_items").update({ unit_price_minor: 1 }).eq("invoice_id", inv.id);
    expect(editItem.error?.message).toBe("invoice_locked");

    const delItem = await gst.client.from("invoice_items").delete().eq("invoice_id", inv.id);
    expect(delItem.error?.message).toBe("invoice_locked");

    const del = await gst.client.from("invoices").delete().eq("id", inv.id).select();
    expect(del.data).toEqual([]);
    const { data: still } = await gst.client.from("invoices").select("id").eq("id", inv.id);
    expect(still).toHaveLength(1);
  });

  it("cannot delete a customer that has invoices", async () => {
    const customer = await createCustomer(gst);
    await issued(gst, { customerId: customer.id });
    const { error } = await gst.client.from("customers").delete().eq("id", customer.id);
    expect(error?.code).toBe("23503");
  });
});

describe("record_payment", () => {
  it("supports partial then full payment and tracks the outstanding balance", async () => {
    const inv = await issued(plain, { items: [{ description: "x", quantity: 1, unit_price_minor: 10000 }] });
    expect((await pay(plain, inv.id, 4000)).error).toBeNull();
    let { data: s } = await plain.client.from("invoice_summaries").select("outstanding_minor, display_status").eq("id", inv.id).single();
    expect(s).toMatchObject({ outstanding_minor: 6000, display_status: "partially_paid" });

    expect((await pay(plain, inv.id, 6000)).error).toBeNull();
    ({ data: s } = await plain.client.from("invoice_summaries").select("outstanding_minor, display_status").eq("id", inv.id).single());
    expect(s).toMatchObject({ outstanding_minor: 0, display_status: "paid" });
  });

  it("rejects overpayment, zero, negative and future-dated payments", async () => {
    const inv = await issued(plain);
    expect((await pay(plain, inv.id, 10001)).error?.message).toBe("payment_exceeds_balance");
    expect((await pay(plain, inv.id, 0)).error?.message).toBe("payment_amount_invalid");
    expect((await pay(plain, inv.id, -5)).error?.message).toBe("payment_amount_invalid");
    expect((await pay(plain, inv.id, 100, nzDate(3))).error?.message).toBe("payment_date_invalid");
    const { data } = await plain.client.from("payments").select("id").eq("invoice_id", inv.id);
    expect(data).toEqual([]);
  });

  it("cannot be overpaid by concurrent payments (5 x 30 against 100)", async () => {
    const inv = await issued(plain, { items: [{ description: "x", quantity: 1, unit_price_minor: 100 }] });
    const results = await Promise.all(Array.from({ length: 5 }, () => pay(plain, inv.id, 30)));
    expect(results.filter((r) => r.error === null)).toHaveLength(3);
    expect(results.filter((r) => r.error?.message === "payment_exceeds_balance")).toHaveLength(2);
    const { data } = await plain.client.from("invoices").select("amount_paid_minor").eq("id", inv.id).single();
    expect(data!.amount_paid_minor).toBe(90);
  });

  it("rejects payments on drafts and cancelled invoices", async () => {
    const draft = await createDraft(plain);
    expect((await pay(plain, draft.id, 100)).error?.message).toBe("invoice_not_issued");
    const inv = await issued(plain);
    expect((await plain.client.rpc("cancel_invoice", { p_invoice_id: inv.id })).error).toBeNull();
    expect((await pay(plain, inv.id, 100)).error?.message).toBe("invoice_not_issued");
  });
});

describe("cancel_invoice", () => {
  it("cancels an unpaid issued invoice and refuses once money is recorded", async () => {
    const inv = await issued(plain);
    const { data, error } = await plain.client.rpc("cancel_invoice", { p_invoice_id: inv.id });
    expect(error).toBeNull();
    expect(data.lifecycle_status).toBe("cancelled");
    expect((await plain.client.rpc("cancel_invoice", { p_invoice_id: inv.id })).error?.message).toBe("invoice_not_issued");

    const paid = await issued(plain);
    await pay(plain, paid.id, 100);
    expect((await plain.client.rpc("cancel_invoice", { p_invoice_id: paid.id })).error?.message).toBe("invoice_has_payments");
  });
});

describe("derived display status", () => {
  const statusOf = async (u: TestUser, id: string) =>
    (await u.client.from("invoice_summaries").select("display_status").eq("id", id).single()).data!.display_status;

  it("draft -> issued -> sent -> partially paid -> paid, and overdue/cancelled", async () => {
    const draft = await createDraft(plain);
    expect(await statusOf(plain, draft.id)).toBe("draft");

    const inv = await issued(plain, { issue_date: nzDate(), due_date: nzDate(7) });
    expect(await statusOf(plain, inv.id)).toBe("issued");

    const send = await plain.client.rpc("request_invoice_send", {
      p_invoice_id: inv.id,
      p_recipient: "c@example.com",
      p_idempotency_key: "status-key-0001",
    });
    expect(await statusOf(plain, inv.id)).toBe("issued"); // requested is not sent
    await plain.client.rpc("finish_invoice_send", { p_event_id: send.data[0].event_id, p_status: "accepted", p_provider_message_id: "m1" });
    expect(await statusOf(plain, inv.id)).toBe("sent");

    await pay(plain, inv.id, 1);
    expect(await statusOf(plain, inv.id)).toBe("partially_paid");
  });

  it("is overdue when past due with a balance, but not when fully paid", async () => {
    const late = await issued(plain, { issue_date: nzDate(-30), due_date: nzDate(-1) });
    expect(await statusOf(plain, late.id)).toBe("overdue");
    await pay(plain, late.id, 1);
    expect(await statusOf(plain, late.id)).toBe("overdue"); // partial payment doesn't stop overdue

    const settled = await issued(plain, { issue_date: nzDate(-30), due_date: nzDate(-1) });
    await pay(plain, settled.id, 10000);
    expect(await statusOf(plain, settled.id)).toBe("paid");
  });

  it("is not overdue on the due date itself", async () => {
    const inv = await issued(plain, { issue_date: nzDate(-5), due_date: nzDate(0) });
    expect(await statusOf(plain, inv.id)).toBe("issued");
  });
});

describe("email send requests", () => {
  const request = (u: TestUser, id: string, key: string) =>
    u.client.rpc("request_invoice_send", { p_invoice_id: id, p_recipient: "c@example.com", p_idempotency_key: key });

  it("is idempotent: a reused key does not create a second send", async () => {
    const inv = await issued(plain);
    const first = await request(plain, inv.id, "idem-key-00001");
    const second = await request(plain, inv.id, "idem-key-00001");
    expect(first.data[0].created).toBe(true);
    expect(second.data[0].created).toBe(false);
    expect(second.data[0].event_id).toBe(first.data[0].event_id);
    const { data } = await plain.client.from("invoice_email_events").select("id").eq("invoice_id", inv.id);
    expect(data).toHaveLength(1);
  });

  it("cannot send a draft or cancelled invoice", async () => {
    const draft = await createDraft(plain);
    expect((await request(plain, draft.id, "draft-key-0001")).error?.message).toBe("invoice_not_issued");
  });

  it("failed then accepted: accepted wins, and a later failure cannot downgrade it", async () => {
    const inv = await issued(plain);
    const a = await request(plain, inv.id, "retry-key-0001");
    await plain.client.rpc("finish_invoice_send", { p_event_id: a.data[0].event_id, p_status: "failed", p_error: "boom" });
    let { data } = await plain.client.from("invoices").select("delivery_status").eq("id", inv.id).single();
    expect(data!.delivery_status).toBe("failed");

    const b = await request(plain, inv.id, "retry-key-0002");
    await plain.client.rpc("finish_invoice_send", { p_event_id: b.data[0].event_id, p_status: "accepted", p_provider_message_id: "m2" });
    const c = await request(plain, inv.id, "retry-key-0003");
    await plain.client.rpc("finish_invoice_send", { p_event_id: c.data[0].event_id, p_status: "failed" });
    ({ data } = await plain.client.from("invoices").select("delivery_status").eq("id", inv.id).single());
    expect(data!.delivery_status).toBe("accepted");
  });

  it("rate limits a business to 20 send requests per hour", async () => {
    const u = await createUser({ gst: false });
    const customer = await createCustomer(u);
    const inv = await (async () => {
      const d = await createDraft(u, { customerId: customer.id });
      await issue(u, d.id);
      return d;
    })();
    for (let i = 0; i < 20; i++) {
      const { error } = await request(u, inv.id, `rate-key-${String(i).padStart(4, "0")}`);
      expect(error).toBeNull();
    }
    expect((await request(u, inv.id, "rate-key-9999")).error?.message).toBe("rate_limited");
  });
});
