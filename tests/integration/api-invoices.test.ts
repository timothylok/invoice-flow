import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as invoices from "@/app/api/v1/invoices/route";
import * as invoice from "@/app/api/v1/invoices/[id]/route";
import * as issueRoute from "@/app/api/v1/invoices/[id]/issue/route";
import * as cancelRoute from "@/app/api/v1/invoices/[id]/cancel/route";
import { cleanupUsers, createCustomer, createUser, nzDate, type TestUser } from "./helpers";

type Handler = (req: Request, ctx: { params: Promise<never> }) => Promise<Response>;
async function call(handler: unknown, token: string, o: { method?: string; query?: string; body?: unknown; id?: string } = {}) {
  const res = await (handler as Handler)(
    new Request(`http://localhost/api/v1/invoices${o.query ?? ""}`, {
      method: o.method ?? "GET",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
    }),
    { params: Promise.resolve({ id: o.id }) as Promise<never> },
  );
  return { status: res.status, json: (await res.json()) as { data?: any; meta?: any; error?: any } };
}

let a: TestUser, b: TestUser, ta: string, tb: string, custA: string, custB: string;
beforeAll(async () => {
  [a, b] = await Promise.all([createUser({ gst: true }), createUser({ gst: true })]);
  ta = (await a.client.auth.getSession()).data.session!.access_token;
  tb = (await b.client.auth.getSession()).data.session!.access_token;
  custA = (await createCustomer(a, "Zed Customer")).id;
  custB = (await createCustomer(b, "Other Tenant Co")).id;
});
afterAll(cleanupUsers);

const body = (customer_id: string, extra: object = {}) => ({
  customer_id,
  issue_date: nzDate(),
  due_date: nzDate(14),
  items: [{ description: "Work", quantity: 2.5, unit_price_minor: 10000 }],
  ...extra,
});

describe("invoice API", () => {
  it("creates a draft, ignoring any client-supplied totals, tax, status, number or business", async () => {
    const r = await call(invoices.POST, ta, {
      method: "POST",
      body: body(custA, { total_minor: 1, tax_minor: 999, tax_rate_bp: 5000, lifecycle_status: "issued", invoice_number: "HACK-1", business_id: b.businessId, subtotal_minor: 5 }),
    });
    expect(r.status).toBe(201);
    expect(r.json.data.invoice).toMatchObject({ lifecycle_status: "draft", invoice_number: null, business_id: a.businessId, subtotal_minor: 25000, tax_minor: 3750, total_minor: 28750, display_status: "draft" });
    expect(r.json.data.items).toHaveLength(1);
  });

  it("validates input with field-level details", async () => {
    const r = await call(invoices.POST, ta, { method: "POST", body: { customer_id: "nope", issue_date: "2027-02-30", due_date: "x", discount_bp: 20000, items: [{ description: "", quantity: 0, unit_price_minor: -1.5 }] } });
    expect(r.status).toBe(422);
    const paths = (r.json.error.details as { path: string }[]).map((d) => d.path);
    expect(paths).toEqual(expect.arrayContaining(["customer_id", "issue_date", "due_date", "discount_bp", "items.0.description", "items.0.quantity", "items.0.unit_price_minor"]));
    expect((await call(invoices.POST, ta, { method: "POST", body: body(custA, { issue_date: "2027-03-02", due_date: "2027-03-01" }) })).status).toBe(422);
    expect((await call(invoices.POST, ta, { method: "POST", body: body(custA, { items: [{ description: "x", quantity: 1.0001, unit_price_minor: 1 }] }) })).status).toBe(422);
    expect((await call(invoices.POST, ta, { method: "POST", body: body(custA, { items: [{ description: "x", quantity: 1, unit_price_minor: 1e15 }] }) })).status).toBe(422);
  });

  it("rejects another tenant's customer", async () => {
    const r = await call(invoices.POST, ta, { method: "POST", body: body(custB) });
    expect(r.status).toBe(422);
    expect(r.json.error.message).toBe("Choose a customer.");
  });

  it("full lifecycle: edit draft, issue (numbered), then edit/delete refused, cancel", async () => {
    const created = await call(invoices.POST, ta, { method: "POST", body: body(custA) });
    const id = created.json.data.invoice.id;

    const edited = await call(invoice.PUT, ta, { method: "PUT", id, body: body(custA, { discount_bp: 1000, items: [{ description: "Changed", quantity: 1, unit_price_minor: 20000 }] }) });
    expect(edited.status).toBe(200);
    expect(edited.json.data.invoice).toMatchObject({ id, subtotal_minor: 20000, discount_minor: 2000, tax_minor: 2700, total_minor: 20700 });
    expect(edited.json.data.items.map((i: { description: string }) => i.description)).toEqual(["Changed"]);

    const issued = await call(issueRoute.POST, ta, { method: "POST", id });
    expect(issued.status).toBe(200);
    expect(issued.json.data.invoice).toMatchObject({ lifecycle_status: "issued", display_status: "issued", total_minor: 20700 });
    expect(issued.json.data.invoice.invoice_number).toMatch(/^INV-\d{6}$/);

    expect((await call(invoice.PUT, ta, { method: "PUT", id, body: body(custA) })).status).toBe(409);
    expect((await call(invoice.DELETE, ta, { method: "DELETE", id })).status).toBe(404); // not a draft: RLS hides it from delete
    expect((await call(issueRoute.POST, ta, { method: "POST", id })).status).toBe(409); // no double issue, no second number

    const cancelled = await call(cancelRoute.POST, ta, { method: "POST", id });
    expect(cancelled.json.data.invoice.display_status).toBe("cancelled");
    expect((await call(cancelRoute.POST, ta, { method: "POST", id })).status).toBe(409);
  });

  it("issuing an empty draft is a validation error", async () => {
    const d = await call(invoices.POST, ta, { method: "POST", body: body(custA, { items: [] }) });
    const r = await call(issueRoute.POST, ta, { method: "POST", id: d.json.data.invoice.id });
    expect(r.status).toBe(422);
  });

  it("deletes drafts only", async () => {
    const d = await call(invoices.POST, ta, { method: "POST", body: body(custA) });
    const id = d.json.data.invoice.id;
    expect((await call(invoice.DELETE, ta, { method: "DELETE", id })).status).toBe(200);
    expect((await call(invoice.GET, ta, { id })).status).toBe(404);
  });

  it("lists with search, status filter, sort and pagination; meta is correct", async () => {
    const u = await createUser({ gst: false });
    const t = (await u.client.auth.getSession()).data.session!.access_token;
    const c1 = (await createCustomer(u, "Alpha Roofing")).id;
    const c2 = (await createCustomer(u, "Beta 100% Joinery")).id;
    for (const [c, n] of [[c1, 1], [c1, 2], [c2, 3]] as const) {
      const d = await call(invoices.POST, t, { method: "POST", body: body(c, { items: [{ description: "x", quantity: 1, unit_price_minor: n * 1000 }] }) });
      if (n !== 3) await call(issueRoute.POST, t, { method: "POST", id: d.json.data.invoice.id });
    }
    const all = await call(invoices.GET, t, { query: "?pageSize=2&sort=amount_high" });
    expect(all.json.meta).toEqual({ page: 1, pageSize: 2, total: 3, totalPages: 2 });
    expect(all.json.data.map((i: { total_minor: number }) => i.total_minor)).toEqual([3000, 2000]);
    const p2 = await call(invoices.GET, t, { query: "?pageSize=2&page=2&sort=amount_high" });
    expect(p2.json.data.map((i: { total_minor: number }) => i.total_minor)).toEqual([1000]);

    expect((await call(invoices.GET, t, { query: "?status=draft" })).json.meta.total).toBe(1);
    expect((await call(invoices.GET, t, { query: "?status=issued" })).json.meta.total).toBe(2);
    expect((await call(invoices.GET, t, { query: "?q=roofing" })).json.meta.total).toBe(2);
    expect((await call(invoices.GET, t, { query: "?q=100%25" })).json.meta.total).toBe(1);
    expect((await call(invoices.GET, t, { query: "?q=INV-0000" })).json.meta.total).toBe(2);
    expect((await call(invoices.GET, t, { query: `?customer_id=${c2}` })).json.meta.total).toBe(1);
    expect((await call(invoices.GET, t, { query: "?status=bogus" })).status).toBe(422);
    expect((await call(invoices.GET, t, { query: "?sort=bogus" })).status).toBe(422);
  });

  it("isolates tenants on read, edit, issue, cancel and delete; non-UUID ids are 404", async () => {
    const d = await call(invoices.POST, ta, { method: "POST", body: body(custA) });
    const id = d.json.data.invoice.id;
    expect((await call(invoice.GET, tb, { id })).status).toBe(404);
    expect((await call(invoice.PUT, tb, { method: "PUT", id, body: body(custB) })).status).toBe(404);
    expect((await call(invoice.DELETE, tb, { method: "DELETE", id })).status).toBe(404);
    expect((await call(issueRoute.POST, tb, { method: "POST", id })).status).toBe(404);
    expect((await call(cancelRoute.POST, tb, { method: "POST", id })).status).toBe(404);
    expect((await call(invoice.GET, ta, { id: "not-a-uuid" })).status).toBe(404);
    const listB = await call(invoices.GET, tb, {});
    expect(listB.json.data.every((i: { business_id: string }) => i.business_id === b.businessId)).toBe(true);
    expect((await call(invoice.GET, ta, { id })).status).toBe(200); // still intact for the owner
  });

  it("requires a valid token on every route", async () => {
    for (const [h, method] of [[invoices.GET, "GET"], [invoices.POST, "POST"], [invoice.GET, "GET"], [invoice.PUT, "PUT"], [invoice.DELETE, "DELETE"], [issueRoute.POST, "POST"], [cancelRoute.POST, "POST"]] as const) {
      const r = await call(h, "not-a-real-token", { method, id: "00000000-0000-0000-0000-000000000000", body: method === "GET" || method === "DELETE" ? undefined : {} });
      expect(r.status, `${method}`).toBe(401);
    }
  });

  it("concurrent issues of different drafts give unique, gap-free numbers", async () => {
    const u = await createUser({ gst: false });
    const t = (await u.client.auth.getSession()).data.session!.access_token;
    const c = (await createCustomer(u)).id;
    const ids: string[] = [];
    for (let i = 0; i < 12; i++) ids.push((await call(invoices.POST, t, { method: "POST", body: body(c) })).json.data.invoice.id);
    const results = await Promise.all(ids.map((id) => call(issueRoute.POST, t, { method: "POST", id })));
    expect(results.every((r) => r.status === 200)).toBe(true);
    const nums = results.map((r) => Number(r.json.data.invoice.invoice_number.slice(-6))).sort((x, y) => x - y);
    expect(nums).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  }, 60_000);

  it("concurrent issues of the SAME draft: exactly one wins", async () => {
    const d = await call(invoices.POST, ta, { method: "POST", body: body(custA) });
    const id = d.json.data.invoice.id;
    const results = await Promise.all(Array.from({ length: 5 }, () => call(issueRoute.POST, ta, { method: "POST", id })));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(4);
  });
});
