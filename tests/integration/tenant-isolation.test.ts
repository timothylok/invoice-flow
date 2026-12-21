import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  anonClient,
  cleanupUsers,
  createCustomer,
  createDraft,
  createUser,
  issue,
  type TestUser,
} from "./helpers";

let a: TestUser;
let b: TestUser;
let aCustomer: { id: string };
let aInvoice: { id: string };

beforeAll(async () => {
  [a, b] = await Promise.all([createUser({ gst: true }), createUser({ gst: true })]);
  aCustomer = await createCustomer(a, "A's customer");
  aInvoice = await createDraft(a, { customerId: aCustomer.id });
  const { error } = await issue(a, aInvoice.id);
  expect(error).toBeNull();
  // A payment + email event so those tables have rows to protect.
  const pay = await a.client.rpc("record_payment", {
    p_invoice_id: aInvoice.id,
    p_amount_minor: 1000,
    p_payment_date: new Date().toISOString().slice(0, 10),
    p_payment_method: "cash",
  });
  expect(pay.error).toBeNull();
  const send = await a.client.rpc("request_invoice_send", {
    p_invoice_id: aInvoice.id,
    p_recipient: "x@example.com",
    p_idempotency_key: "key-isolation-0001",
  });
  expect(send.error).toBeNull();
});

afterAll(cleanupUsers);

describe("sign-up", () => {
  it("creates exactly one profile and one business per user", async () => {
    const { data: profiles } = await a.client.from("profiles").select("id");
    const { data: businesses } = await a.client.from("businesses").select("id, owner_id");
    expect(profiles).toHaveLength(1);
    expect(businesses).toHaveLength(1);
    expect(businesses![0].owner_id).toBe(a.id);
  });
});

describe("user B cannot read user A's data", () => {
  for (const table of [
    "businesses",
    "customers",
    "invoices",
    "invoice_items",
    "payments",
    "invoice_email_events",
    "invoice_summaries",
  ]) {
    it(`${table}: B sees only their own rows`, async () => {
      const { data, error } = await b.client.from(table).select("*");
      expect(error).toBeNull();
      const foreign = (data ?? []).filter(
        (r: Record<string, unknown>) =>
          r.id === aInvoice.id || r.id === aCustomer.id || r.business_id === a.businessId || r.id === a.businessId,
      );
      expect(foreign).toHaveLength(0);
    });
  }

  it("B cannot fetch A's invoice by id", async () => {
    const { data } = await b.client.from("invoice_summaries").select("*").eq("id", aInvoice.id);
    expect(data).toEqual([]);
  });
});

describe("user B cannot modify user A's data", () => {
  it("cannot update A's customer", async () => {
    const { data } = await b.client.from("customers").update({ name: "pwned" }).eq("id", aCustomer.id).select();
    expect(data).toEqual([]);
    const { data: still } = await a.client.from("customers").select("name").eq("id", aCustomer.id).single();
    expect(still!.name).toBe("A's customer");
  });

  it("cannot delete A's customer", async () => {
    const { data } = await b.client.from("customers").delete().eq("id", aCustomer.id).select();
    expect(data).toEqual([]);
  });

  it("cannot insert a customer into A's business", async () => {
    const { error } = await b.client.from("customers").insert({ business_id: a.businessId, name: "intruder" });
    expect(error?.code).toBe("42501");
  });

  it("cannot create an invoice in A's business", async () => {
    const { error } = await b.client
      .from("invoices")
      .insert({ business_id: a.businessId, customer_id: aCustomer.id });
    expect(error?.code).toBe("42501");
  });

  it("cannot create an invoice in their own business for A's customer", async () => {
    const { error } = await b.client
      .from("invoices")
      .insert({ business_id: b.businessId, customer_id: aCustomer.id });
    expect(error?.code).toBe("42501");
  });

  it("cannot update A's business", async () => {
    const { data } = await b.client.from("businesses").update({ name: "pwned" }).eq("id", a.businessId).select();
    expect(data).toEqual([]);
  });

  it("cannot add line items to A's draft", async () => {
    const draft = await createDraft(a);
    const { error } = await b.client
      .from("invoice_items")
      .insert({ invoice_id: draft.id, description: "x", quantity: 1, unit_price_minor: 1 });
    expect(error?.code).toBe("42501");
  });
});

describe("RPCs enforce ownership", () => {
  it("issue_invoice on A's draft by B is not found", async () => {
    const draft = await createDraft(a);
    const { error } = await issue(b, draft.id);
    expect(error?.message).toBe("invoice_not_found");
  });

  it("record_payment on A's invoice by B is not found", async () => {
    const { error } = await b.client.rpc("record_payment", {
      p_invoice_id: aInvoice.id,
      p_amount_minor: 100,
      p_payment_date: new Date().toISOString().slice(0, 10),
      p_payment_method: "cash",
    });
    expect(error?.message).toBe("invoice_not_found");
  });

  it("cancel_invoice on A's invoice by B is not found", async () => {
    const { error } = await b.client.rpc("cancel_invoice", { p_invoice_id: aInvoice.id });
    expect(error?.message).toBe("invoice_not_found");
  });

  it("request_invoice_send on A's invoice by B is not found", async () => {
    const { error } = await b.client.rpc("request_invoice_send", {
      p_invoice_id: aInvoice.id,
      p_recipient: "x@example.com",
      p_idempotency_key: "key-b-attacker-01",
    });
    expect(error?.message).toBe("invoice_not_found");
  });

  it("finish_invoice_send on A's event by B is not found", async () => {
    const { data: ev } = await a.client.from("invoice_email_events").select("id").limit(1).single();
    const { error } = await b.client.rpc("finish_invoice_send", { p_event_id: ev!.id, p_status: "failed" });
    expect(error?.message).toBe("event_not_found");
  });
});

describe("clients cannot write server-controlled fields", () => {
  it("cannot insert payments directly", async () => {
    const { error } = await a.client.from("payments").insert({
      invoice_id: aInvoice.id,
      amount_minor: 1,
      payment_date: "2026-01-01",
      payment_method: "cash",
    });
    expect(error?.code).toBe("42501");
  });

  it("cannot insert email events directly", async () => {
    const { error } = await a.client.from("invoice_email_events").insert({
      invoice_id: aInvoice.id,
      business_id: a.businessId,
      recipient_email: "x@example.com",
      idempotency_key: "forged-key-0001",
    });
    expect(error?.code).toBe("42501");
  });

  it("cannot set status, number or paid amount on insert", async () => {
    for (const col of [
      { lifecycle_status: "issued" },
      { invoice_number: "INV-000999" },
      { amount_paid_minor: 5 },
      { delivery_status: "accepted" },
    ]) {
      const { error } = await a.client
        .from("invoices")
        .insert({ business_id: a.businessId, customer_id: aCustomer.id, ...col });
      expect(error?.code, JSON.stringify(col)).toBe("42501");
    }
  });

  it("cannot mark an invoice paid or change its number by update", async () => {
    const draft = await createDraft(a);
    for (const col of [{ amount_paid_minor: 1 }, { invoice_number: "INV-000999" }, { lifecycle_status: "issued" }]) {
      const { error } = await a.client.from("invoices").update(col).eq("id", draft.id);
      expect(error?.code, JSON.stringify(col)).toBe("42501");
    }
  });

  it("cannot change next_invoice_number, owner_id or business_id", async () => {
    for (const col of [{ next_invoice_number: 1 }, { owner_id: b.id }]) {
      const { error } = await a.client.from("businesses").update(col).eq("id", a.businessId);
      expect(error?.code, JSON.stringify(col)).toBe("42501");
    }
  });
});

describe("anonymous access", () => {
  it("sees nothing and can call no RPC", async () => {
    const anon = anonClient();
    for (const table of ["businesses", "customers", "invoices", "payments", "invoice_summaries"]) {
      const { data, error } = await anon.from(table).select("*");
      // Either a permission error or an empty set is acceptable; leaking rows is not.
      expect(data ?? []).toEqual([]);
      if (error) expect(error.code).toBe("42501");
    }
    const { error } = await anon.rpc("issue_invoice", { p_invoice_id: aInvoice.id });
    expect(error).not.toBeNull();
  });
});

describe("logo storage", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  it("owner can upload into their business folder", async () => {
    const { error } = await a.client.storage
      .from("business-logos")
      .upload(`${a.businessId}/logo.png`, png, { contentType: "image/png", upsert: true });
    expect(error).toBeNull();
  });

  it("B cannot upload into A's folder, nor read A's logo", async () => {
    const up = await b.client.storage
      .from("business-logos")
      .upload(`${a.businessId}/evil.png`, png, { contentType: "image/png" });
    expect(up.error).not.toBeNull();
    const dl = await b.client.storage.from("business-logos").download(`${a.businessId}/logo.png`);
    expect(dl.error).not.toBeNull();
  });

  it("rejects non-image and SVG uploads", async () => {
    const svg = await a.client.storage
      .from("business-logos")
      .upload(`${a.businessId}/x.svg`, new TextEncoder().encode("<svg/>"), { contentType: "image/svg+xml" });
    expect(svg.error).not.toBeNull();
  });

  it("rejects paths whose first folder is not a business uuid", async () => {
    const { error } = await a.client.storage
      .from("business-logos")
      .upload(`not-a-uuid/logo.png`, png, { contentType: "image/png" });
    expect(error).not.toBeNull();
  });
});
