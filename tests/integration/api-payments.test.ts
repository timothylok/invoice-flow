import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as invoices from "@/app/api/v1/invoices/route";
import * as issueRoute from "@/app/api/v1/invoices/[id]/issue/route";
import * as cancelRoute from "@/app/api/v1/invoices/[id]/cancel/route";
import * as paymentsRoute from "@/app/api/v1/invoices/[id]/payments/route";
import { admin, cleanupUsers, createCustomer, createUser, nzDate, type TestUser } from "./helpers";

type Handler = (req: Request, ctx: { params: Promise<never> }) => Promise<Response>;
async function call(handler: unknown, token: string, o: { method?: string; id?: string; body?: unknown } = {}) {
  const res = await (handler as Handler)(
    new Request(`http://localhost/api/v1/invoices${o.id ? `/${o.id}` : ""}`, {
      method: o.method ?? "GET",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
    }),
    { params: Promise.resolve({ id: o.id }) as Promise<never> },
  );
  return { status: res.status, json: (await res.json()) as { data?: any; error?: any } };
}

let a: TestUser, b: TestUser, ta: string, tb: string, custA: string;
beforeAll(async () => {
  // Non-GST business so an item of $100.00 gives a total of exactly 10000.
  [a, b] = await Promise.all([createUser(), createUser()]);
  ta = (await a.client.auth.getSession()).data.session!.access_token;
  tb = (await b.client.auth.getSession()).data.session!.access_token;
  custA = (await createCustomer(a, "Payer Co")).id;
});
afterAll(cleanupUsers);

async function issued(total = 10000) {
  const r = await call(invoices.POST, ta, { method: "POST", body: { customer_id: custA, issue_date: nzDate(), due_date: nzDate(14), items: [{ description: "Work", quantity: 1, unit_price_minor: total }] } });
  const id = r.json.data.invoice.id as string;
  expect((await call(issueRoute.POST, ta, { method: "POST", id })).status).toBe(200);
  return id;
}
const pay = (id: string, o: object = {}, token = ta) =>
  call(paymentsRoute.POST, token, { method: "POST", id, body: { amount_minor: 1000, payment_date: nzDate(), payment_method: "bank_transfer", idempotency_key: "pay-" + crypto.randomUUID(), ...o } });
const row = async (id: string) => (await admin.from("invoice_summaries").select("amount_paid_minor,outstanding_minor,display_status").eq("id", id).single()).data!;
const count = async (id: string) => (await admin.from("payments").select("id").eq("invoice_id", id)).data!.length;

describe("payments API", () => {
  it("records partial then full payment and derives the status", async () => {
    const id = await issued();
    const p1 = await pay(id, { amount_minor: 4000, reference: "Ref 1", notes: "first" });
    expect(p1.status).toBe(201);
    expect(p1.json.data).toMatchObject({ amount_minor: 4000, payment_method: "bank_transfer", reference: "Ref 1", invoice_id: id });
    expect(await row(id)).toMatchObject({ amount_paid_minor: 4000, outstanding_minor: 6000, display_status: "partially_paid" });
    expect((await pay(id, { amount_minor: 6000, payment_method: "cash" })).status).toBe(201);
    expect(await row(id)).toMatchObject({ amount_paid_minor: 10000, outstanding_minor: 0, display_status: "paid" });
    const list = await call(paymentsRoute.GET, ta, { id });
    expect(list.json.data).toHaveLength(2);
    // a fully paid invoice takes no more
    expect((await pay(id, { amount_minor: 1 })).status).toBe(422);
  });

  it("a repeated key records the payment once and returns the original", async () => {
    const id = await issued();
    const key = "pay-" + crypto.randomUUID();
    const first = await pay(id, { idempotency_key: key, amount_minor: 2500 });
    const again = await pay(id, { idempotency_key: key, amount_minor: 2500 });
    expect(first.status).toBe(201);
    expect(again.status).toBe(201);
    expect(again.json.data.id).toBe(first.json.data.id);
    expect(await count(id)).toBe(1);
    expect((await row(id)).amount_paid_minor).toBe(2500);
  });

  it("concurrent requests with one key record exactly one payment", async () => {
    const id = await issued();
    const key = "pay-" + crypto.randomUUID();
    const rs = await Promise.all(Array.from({ length: 6 }, () => pay(id, { idempotency_key: key, amount_minor: 3000 })));
    expect(rs.every((r) => r.status === 201)).toBe(true);
    expect(new Set(rs.map((r) => r.json.data.id)).size).toBe(1);
    expect(await count(id)).toBe(1);
    expect((await row(id)).amount_paid_minor).toBe(3000);
  });

  it("concurrent different payments can never overpay (5 x 30 against 100)", async () => {
    const id = await issued();
    const rs = await Promise.all(Array.from({ length: 5 }, () => pay(id, { amount_minor: 3000 })));
    expect(rs.filter((r) => r.status === 201)).toHaveLength(3);
    expect(rs.filter((r) => r.status === 422)).toHaveLength(2);
    expect(await row(id)).toMatchObject({ amount_paid_minor: 9000, outstanding_minor: 1000 });
  });

  it("validates input and refuses impossible payments", async () => {
    const id = await issued();
    for (const bad of [{ amount_minor: 0 }, { amount_minor: -5 }, { amount_minor: 10.5 }, { amount_minor: 10001 }, { payment_method: "bitcoin" }, { payment_date: "2027-02-30" }, { payment_date: nzDate(3) }, { idempotency_key: "x" }]) {
      const r = await pay(id, bad);
      expect(r.status, JSON.stringify(bad)).toBe(422);
    }
    expect(await count(id)).toBe(0);
    const draftRes = await call(invoices.POST, ta, { method: "POST", body: { customer_id: custA, issue_date: nzDate(), due_date: nzDate(), items: [{ description: "x", quantity: 1, unit_price_minor: 100 }] } });
    expect((await pay(draftRes.json.data.invoice.id)).status).toBe(409);
  });

  it("a cancelled invoice takes no payment, and a paid-on invoice cannot be cancelled", async () => {
    const c = await issued();
    await call(cancelRoute.POST, ta, { method: "POST", id: c });
    expect((await pay(c)).status).toBe(409);
    const p = await issued();
    await pay(p);
    expect((await call(cancelRoute.POST, ta, { method: "POST", id: p })).status).toBe(409);
  });

  it("ignores client-supplied totals/ids and keeps tenants apart", async () => {
    const id = await issued();
    const r = await pay(id, { invoice_id: "00000000-0000-0000-0000-000000000000", business_id: b.businessId, amount_paid_minor: 9999 });
    expect(r.status).toBe(201);
    expect(await row(id)).toMatchObject({ amount_paid_minor: 1000 });
    expect((await pay(id, {}, tb)).status).toBe(404);
    expect((await call(paymentsRoute.GET, tb, { id })).status).toBe(404);
    expect(await count(id)).toBe(1);
    expect((await call(paymentsRoute.GET, "bad", { id })).status).toBe(401);
    expect((await call(paymentsRoute.POST, "bad", { method: "POST", id, body: {} })).status).toBe(401);
  });
});
