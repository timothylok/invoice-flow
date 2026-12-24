import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as invoices from "@/app/api/v1/invoices/route";
import * as issueRoute from "@/app/api/v1/invoices/[id]/issue/route";
import * as creditRoute from "@/app/api/v1/invoices/[id]/credit-notes/route";
import * as cnDetail from "@/app/api/v1/credit-notes/[id]/route";
import * as cnPdf from "@/app/api/v1/credit-notes/[id]/pdf/route";
import { previewCredit, sumCredited } from "@/features/credit-notes/domain";
import { admin, cleanupUsers, createCustomer, createUser, nzDate, type TestUser } from "./helpers";

type Handler = (req: Request, ctx: { params: Promise<never> }) => Promise<Response>;
async function raw(handler: unknown, token: string, params: Record<string, string | undefined>, o: { method?: string; body?: unknown; url?: string } = {}) {
  return (handler as Handler)(
    new Request(o.url ?? "http://localhost/api/v1/x", {
      method: o.method ?? "GET",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
    }),
    { params: Promise.resolve(params) as Promise<never> },
  );
}
const call = async (...a: Parameters<typeof raw>) => {
  const res = await raw(...a);
  return { status: res.status, json: (await res.json()) as { data?: any; error?: any } };
};

let a: TestUser, b: TestUser, ta: string, tb: string, custA: string;
beforeAll(async () => {
  [a, b] = await Promise.all([createUser({ gst: true, businessName: "Kea Construction Ltd" }), createUser({ gst: true })]);
  ta = (await a.client.auth.getSession()).data.session!.access_token;
  tb = (await b.client.auth.getSession()).data.session!.access_token;
  custA = (await createCustomer(a, "Credit Customer")).id;
});
afterAll(cleanupUsers);

async function issued(items = [{ description: "Work", quantity: 2, unit_price_minor: 5000 }], discount_bp = 0) {
  const r = await call(invoices.POST, ta, {}, { method: "POST", body: { customer_id: custA, issue_date: nzDate(), due_date: nzDate(14), discount_bp, items } });
  const id = r.json.data.invoice.id as string;
  expect((await call(issueRoute.POST, ta, { id }, { method: "POST" })).status).toBe(200);
  return id;
}
const body = (o: object = {}) => ({ reason: "Price was wrong", idempotency_key: "cn-" + crypto.randomUUID(), ...o });
const post = (id: string, b: object, token = ta) => call(creditRoute.POST, token, { id }, { method: "POST", body: b });

describe("credit notes API", () => {
  it("issues a credit note by line, lists it, returns its lines, and is idempotent", async () => {
    const id = await issued();
    const line = (await admin.from("invoice_items").select("id").eq("invoice_id", id).single()).data!;
    const b1 = body({ items: [{ invoice_item_id: line.id, quantity: 1 }] });
    const r = await post(id, b1);
    expect(r.status).toBe(201);
    expect(r.json.data).toMatchObject({ credit_note_number: expect.stringMatching(/^CN-\d{6}$/), subtotal_minor: 5000, tax_minor: 750, total_minor: 5750, reason: "Price was wrong" });
    const again = await post(id, b1);
    expect(again.json.data.id).toBe(r.json.data.id);
    const list = await call(creditRoute.GET, ta, { id });
    expect(list.json.data).toHaveLength(1);
    const detail = await call(cnDetail.GET, ta, { id: r.json.data.id });
    expect(detail.json.data.items).toMatchObject([{ description: "Work", line_total_minor: 5000 }]);
  });

  it("validates the body: reason required, something to credit, sane amounts", async () => {
    const id = await issued();
    expect((await post(id, { idempotency_key: "cn-12345678", credit_all: true })).status).toBe(422);
    expect((await post(id, body({ reason: "   ", credit_all: true }))).status).toBe(422);
    expect((await post(id, body())).status).toBe(422); // nothing chosen
    expect((await post(id, body({ items: [{ description: "x", unit_price_minor: 0 }] }))).status).toBe(422);
    expect((await post(id, body({ items: [{ invoice_item_id: "nope", quantity: 1 }] }))).status).toBe(422);
    expect((await post(id, body({ items: [{ description: "Too much", unit_price_minor: 10001 }] }))).status).toBe(422);
    expect((await call(creditRoute.GET, ta, { id })).json.data).toHaveLength(0);
  });

  it("another business gets 404 for the invoice, the credit note and its PDF", async () => {
    const id = await issued();
    const cn = (await post(id, body({ credit_all: true }))).json.data;
    expect((await post(id, body({ credit_all: true }), tb)).status).toBe(404);
    expect((await call(creditRoute.GET, tb, { id })).status).toBe(404);
    expect((await call(cnDetail.GET, tb, { id: cn.id })).status).toBe(404);
    expect((await raw(cnPdf.GET, tb, { id: cn.id })).status).toBe(404);
    expect((await call(cnDetail.GET, ta, { id: "not-a-uuid" })).status).toBe(404);
  });

  it("serves the credit note as a PDF", async () => {
    const id = await issued();
    const cn = (await post(id, body({ credit_all: true, reason: "Invoiced in error" }))).json.data;
    const res = await raw(cnPdf.GET, ta, { id: cn.id }, { url: "http://localhost/x?download=1" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toContain(`${cn.credit_note_number}.pdf`);
    expect(Buffer.from(await res.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
  });
});

describe("TypeScript preview == SQL", () => {
  it("matches issue_credit_note across discounts, GST and several partial credits", async () => {
    for (const discount_bp of [0, 1000, 750]) {
      const id = await issued(
        [
          { description: "A", quantity: 3, unit_price_minor: 3333 },
          { description: "B", quantity: 1.5, unit_price_minor: 1999 },
          { description: "C", quantity: 1, unit_price_minor: 7 },
        ],
        discount_bp,
      );
      const inv = (await admin.from("invoices").select("discount_bp,tax_rate_bp,subtotal_minor").eq("id", id).single()).data!;
      const prior: ReturnType<typeof sumCredited>[] = [];
      for (const cents of [7, 1234, 3, 4999, 1]) {
        const before = sumCredited(prior);
        const want = previewCredit(inv, before, cents);
        const r = await post(id, body({ items: [{ description: "Part", unit_price_minor: cents }] }));
        expect(r.status, `discount ${discount_bp} credit ${cents}`).toBe(201);
        expect(r.json.data).toMatchObject({ subtotal_minor: want.subtotal_minor, discount_minor: want.discount_minor, tax_minor: want.tax_minor, total_minor: want.total_minor });
        prior.push(r.json.data);
      }
      const rest = previewCredit(inv, sumCredited(prior), inv.subtotal_minor - sumCredited(prior).subtotal_minor);
      expect(rest.exceeds).toBe(false);
      const closing = await post(id, body({ credit_all: true }));
      expect(closing.json.data).toMatchObject({ total_minor: rest.total_minor, tax_minor: rest.tax_minor });
      const all = sumCredited([...prior, closing.json.data]);
      const full = (await admin.from("invoices").select("subtotal_minor,discount_minor,tax_minor,total_minor,credited_minor").eq("id", id).single()).data!;
      expect(all).toEqual({ subtotal_minor: full.subtotal_minor, discount_minor: full.discount_minor, tax_minor: full.tax_minor });
      expect(full.credited_minor).toBe(full.total_minor);
    }
  }, 120_000);
});
