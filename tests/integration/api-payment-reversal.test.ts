import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as invoices from "@/app/api/v1/invoices/route";
import * as issueRoute from "@/app/api/v1/invoices/[id]/issue/route";
import * as cancelRoute from "@/app/api/v1/invoices/[id]/cancel/route";
import * as paymentsRoute from "@/app/api/v1/invoices/[id]/payments/route";
import * as reverseRoute from "@/app/api/v1/invoices/[id]/payments/[paymentId]/reverse/route";
import { admin, anonClient, cleanupUsers, createCustomer, createUser, nzDate, type TestUser } from "./helpers";

type Handler = (req: Request, ctx: { params: Promise<never> }) => Promise<Response>;
async function call(handler: unknown, token: string, params: Record<string, string | undefined>, o: { method?: string; body?: unknown } = {}) {
  const res = await (handler as Handler)(
    new Request("http://localhost/api/v1/invoices", {
      method: o.method ?? "GET",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
    }),
    { params: Promise.resolve(params) as Promise<never> },
  );
  return { status: res.status, json: (await res.json()) as { data?: any; error?: any } };
}

let a: TestUser, b: TestUser, ta: string, tb: string, custA: string;
beforeAll(async () => {
  [a, b] = await Promise.all([createUser(), createUser()]);
  ta = (await a.client.auth.getSession()).data.session!.access_token;
  tb = (await b.client.auth.getSession()).data.session!.access_token;
  custA = (await createCustomer(a, "Reversal Co")).id;
});
afterAll(cleanupUsers);

async function issued(total = 10000) {
  const r = await call(invoices.POST, ta, {}, { method: "POST", body: { customer_id: custA, issue_date: nzDate(), due_date: nzDate(14), items: [{ description: "Work", quantity: 1, unit_price_minor: total }] } });
  const id = r.json.data.invoice.id as string;
  expect((await call(issueRoute.POST, ta, { id }, { method: "POST" })).status).toBe(200);
  return id;
}
const pay = (id: string, o: object = {}) =>
  call(paymentsRoute.POST, ta, { id }, { method: "POST", body: { amount_minor: 4000, payment_date: nzDate(), payment_method: "bank_transfer", idempotency_key: "pay-" + crypto.randomUUID(), ...o } });
const reverse = (id: string, paymentId: string, body: object = {}, token = ta) => call(reverseRoute.POST, token, { id, paymentId }, { method: "POST", body });
const row = async (id: string) => (await admin.from("invoice_summaries").select("amount_paid_minor,outstanding_minor,display_status").eq("id", id).single()).data!;
/** The invariant: the invoice's paid total is exactly the sum of its payments that are not reversed. */
const liveSum = async (id: string) =>
  ((await admin.from("payments").select("amount_minor").eq("invoice_id", id).is("reversed_at", null)).data ?? []).reduce((s, p) => s + p.amount_minor, 0);
const received = async () => Number((await a.client.rpc("dashboard_metrics", {})).data![0].received_minor);

describe("payment reversal", () => {
  it("puts the balance and status back, keeps the row, and holds the paid-total invariant", async () => {
    const id = await issued();
    const p1 = (await pay(id, { amount_minor: 4000 })).json.data;
    const p2 = (await pay(id, { amount_minor: 6000, payment_method: "cash" })).json.data;
    expect(await row(id)).toMatchObject({ amount_paid_minor: 10000, display_status: "paid" });

    const r = await reverse(id, p2.id, { reason: "  Entered on the wrong invoice  " });
    expect(r.status).toBe(200);
    expect(r.json.data).toMatchObject({ id: p2.id, amount_minor: 6000, reversal_reason: "Entered on the wrong invoice" });
    expect(r.json.data.reversed_at).toBeTruthy();
    expect(await row(id)).toMatchObject({ amount_paid_minor: 4000, outstanding_minor: 6000, display_status: "partially_paid" });
    expect(await liveSum(id)).toBe(4000);

    // The reversed payment is still listed, marked, and the owner can pay the balance again.
    const list = await call(paymentsRoute.GET, ta, { id });
    expect(list.json.data).toHaveLength(2);
    expect(list.json.data.find((p: any) => p.id === p2.id).reversed_at).toBeTruthy();
    expect(list.json.data.find((p: any) => p.id === p1.id).reversed_at).toBeNull();
    expect((await pay(id, { amount_minor: 6000 })).status).toBe(201);
    expect(await row(id)).toMatchObject({ amount_paid_minor: 10000, display_status: "paid" });
    expect(await liveSum(id)).toBe(10000);
  });

  it("is idempotent: repeating or racing a reversal subtracts once", async () => {
    const id = await issued();
    const p = (await pay(id, { amount_minor: 3000 })).json.data;
    const [x, y] = await Promise.all([reverse(id, p.id), reverse(id, p.id)]);
    expect([x.status, y.status]).toEqual([200, 200]);
    expect(await row(id)).toMatchObject({ amount_paid_minor: 0 });
    const again = await reverse(id, p.id, { reason: "a different reason" });
    expect(again.status).toBe(200);
    expect(again.json.data.reversal_reason).toBeNull(); // the first reversal stands unchanged
    expect(await row(id)).toMatchObject({ amount_paid_minor: 0 });
    expect(await liveSum(id)).toBe(0);
  });

  it("a retry of the original payment key does not bring a reversed payment back", async () => {
    const id = await issued();
    const key = "pay-" + crypto.randomUUID();
    const p = (await pay(id, { idempotency_key: key, amount_minor: 2500 })).json.data;
    await reverse(id, p.id);
    const retry = await pay(id, { idempotency_key: key, amount_minor: 2500 });
    expect(retry.json.data.id).toBe(p.id);
    expect(await row(id)).toMatchObject({ amount_paid_minor: 0 });
    expect(await liveSum(id)).toBe(0);
  });

  it("makes an invoice cancellable again only once every payment is reversed", async () => {
    const id = await issued();
    const p = (await pay(id)).json.data;
    expect((await call(cancelRoute.POST, ta, { id }, { method: "POST" })).status).toBe(409);
    await reverse(id, p.id);
    expect((await call(cancelRoute.POST, ta, { id }, { method: "POST" })).status).toBe(200);
  });

  it("drops a reversed payment from the dashboard's received total", async () => {
    const id = await issued();
    const before = await received();
    const p = (await pay(id, { amount_minor: 5000 })).json.data;
    expect(await received()).toBe(before + 5000);
    await reverse(id, p.id);
    expect(await received()).toBe(before);
  });

  it("stores an optional reason, treats blank as none, and refuses an over-long one", async () => {
    const id = await issued();
    const p1 = (await pay(id, { amount_minor: 1000 })).json.data;
    const p2 = (await pay(id, { amount_minor: 1000 })).json.data;
    expect((await reverse(id, p1.id, {})).json.data.reversal_reason).toBeNull();
    expect((await reverse(id, p2.id, { reason: "   " })).json.data.reversal_reason).toBeNull();
    const p3 = (await pay(id, { amount_minor: 1000 })).json.data;
    expect((await reverse(id, p3.id, { reason: "x".repeat(501) })).status).toBe(422);
    expect((await admin.from("payments").select("reversed_at").eq("id", p3.id).single()).data!.reversed_at).toBeNull();
  });
});

describe("reversal access", () => {
  it("another business cannot reverse a payment, and nothing changes", async () => {
    const id = await issued();
    const p = (await pay(id, { amount_minor: 2000 })).json.data;
    expect((await reverse(id, p.id, {}, tb)).status).toBe(404);
    expect((await b.client.rpc("reverse_payment", { p_payment_id: p.id })).error).not.toBeNull();
    expect(await row(id)).toMatchObject({ amount_paid_minor: 2000 });
    expect((await admin.from("payments").select("reversed_at").eq("id", p.id).single()).data!.reversed_at).toBeNull();
  });

  it("the payment must belong to the invoice in the URL, and ids must be real", async () => {
    const one = await issued();
    const two = await issued();
    const p = (await pay(one, { amount_minor: 2000 })).json.data;
    expect((await reverse(two, p.id)).status).toBe(404);
    expect((await reverse(one, "not-a-uuid")).status).toBe(404);
    expect((await reverse(one, crypto.randomUUID())).status).toBe(404);
    expect(await row(one)).toMatchObject({ amount_paid_minor: 2000 });
  });

  it("requires a signed-in user and cannot be done by writing the table directly", async () => {
    const id = await issued();
    const p = (await pay(id, { amount_minor: 2000 })).json.data;
    expect((await anonClient().rpc("reverse_payment", { p_payment_id: p.id })).error).not.toBeNull();
    const direct = await a.client.from("payments").update({ reversed_at: new Date().toISOString() }).eq("id", p.id).select();
    expect(direct.data ?? []).toEqual([]);
    expect(await row(id)).toMatchObject({ amount_paid_minor: 2000 });
    expect((await admin.from("payments").select("reversed_at").eq("id", p.id).single()).data!.reversed_at).toBeNull();
  });
});
