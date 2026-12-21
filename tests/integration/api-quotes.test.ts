import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as quotes from "@/app/api/v1/quotes/route";
import * as quoteRoute from "@/app/api/v1/quotes/[id]/route";
import * as issueRoute from "@/app/api/v1/quotes/[id]/issue/route";
import * as decisionRoute from "@/app/api/v1/quotes/[id]/decision/route";
import * as convertRoute from "@/app/api/v1/quotes/[id]/convert/route";
import * as pdfRoute from "@/app/api/v1/quotes/[id]/pdf/route";
import * as sendRoute from "@/app/api/v1/quotes/[id]/send/route";
import * as emailsRoute from "@/app/api/v1/quotes/[id]/emails/route";
import * as invoiceRoute from "@/app/api/v1/invoices/[id]/route";
import { admin, cleanupUsers, createCustomer, createUser, nzDate, type TestUser } from "./helpers";

type Handler = (req: Request, ctx: { params: Promise<never> }) => Promise<Response>;
function raw(handler: unknown, token: string, o: { method?: string; id?: string; query?: string; body?: unknown } = {}) {
  return (handler as Handler)(
    new Request(`http://localhost/api/v1/quotes${o.id ? `/${o.id}` : ""}${o.query ?? ""}`, {
      method: o.method ?? "GET",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
    }),
    { params: Promise.resolve({ id: o.id }) as Promise<never> },
  );
}
async function call(handler: unknown, token: string, o: Parameters<typeof raw>[2] = {}) {
  const res = await raw(handler, token, o);
  return { status: res.status, json: (await res.json()) as { data?: any; error?: any } };
}

let a: TestUser, b: TestUser, ta: string, tb: string, custA: string;
const savedProvider = process.env.EMAIL_PROVIDER;
beforeAll(async () => {
  process.env.EMAIL_PROVIDER = "mock";
  [a, b] = await Promise.all([createUser({ gst: true, businessName: "Whangārei Plumbing" }), createUser({ gst: true })]);
  ta = (await a.client.auth.getSession()).data.session!.access_token;
  tb = (await b.client.auth.getSession()).data.session!.access_token;
  custA = (await createCustomer(a, "Tāne Customer")).id;
});
afterAll(async () => {
  process.env.EMAIL_PROVIDER = savedProvider;
  await cleanupUsers();
});

const body = (o: Record<string, unknown> = {}) => ({
  customer_id: custA,
  kind: "quote",
  issue_date: nzDate(),
  expiry_date: nzDate(14),
  items: [{ description: "Replace hot water cylinder", quantity: 1, unit_price_minor: 185000 }],
  ...o,
});
async function draft(o: Record<string, unknown> = {}) {
  const r = await call(quotes.POST, ta, { method: "POST", body: body(o) });
  expect(r.status).toBe(201);
  return r.json.data.quote.id as string;
}
async function issued(o: Record<string, unknown> = {}) {
  const id = await draft(o);
  expect((await call(issueRoute.POST, ta, { method: "POST", id })).status).toBe(200);
  return id;
}

describe("quotes API", () => {
  it("creates, edits and finalises a quote; server computes totals and ignores client totals", async () => {
    const r = await call(quotes.POST, ta, { method: "POST", body: { ...body(), total_minor: 1, tax_minor: 0 } });
    expect(r.status).toBe(201);
    const id = r.json.data.quote.id;
    expect(r.json.data.quote).toMatchObject({ status: "draft", quote_number: null, subtotal_minor: 185000, tax_minor: 27750, total_minor: 212750 });
    const put = await call(quoteRoute.PUT, ta, { method: "PUT", id, body: body({ kind: "estimate", discount_bp: 1000 }) });
    expect(put.status).toBe(200);
    expect(put.json.data.quote).toMatchObject({ kind: "estimate", discount_minor: 18500, total_minor: 191475 });
    const iss = await call(issueRoute.POST, ta, { method: "POST", id });
    expect(iss.json.data.quote.quote_number).toMatch(/^QU-\d{6}$/);
    expect(iss.json.data.quote.display_status).toBe("issued");
    expect((await call(quoteRoute.PUT, ta, { method: "PUT", id, body: body() })).status).toBe(409);
    expect((await call(quoteRoute.DELETE, ta, { method: "DELETE", id })).status).toBe(404);
  });

  it("validates input", async () => {
    const badKind = await call(quotes.POST, ta, { method: "POST", body: body({ kind: "guess" }) });
    expect(badKind.status).toBe(422);
    expect(JSON.stringify(badKind.json.error)).toContain("kind");
    const badExpiry = await call(quotes.POST, ta, { method: "POST", body: body({ expiry_date: nzDate(-1) }) });
    expect(badExpiry.status).toBe(422);
    expect(JSON.stringify(badExpiry.json.error)).toContain("expiry_date");
  });

  it("lists with status filter and search", async () => {
    const id = await issued();
    const list = await call(quotes.GET, ta, { query: "?status=issued" });
    expect(list.status).toBe(200);
    expect(list.json.data.some((q: { id: string }) => q.id === id)).toBe(true);
    expect(list.json.data.every((q: { display_status: string }) => q.display_status === "issued")).toBe(true);
    const search = await call(quotes.GET, ta, { query: "?q=T%C4%81ne" });
    expect(search.json.data.length).toBeGreaterThan(0);
  });

  it("accept then convert gives one draft invoice; repeats return it", async () => {
    const id = await issued();
    expect((await call(convertRoute.POST, ta, { method: "POST", id })).status).toBe(409);
    const acc = await call(decisionRoute.POST, ta, { method: "POST", id, body: { decision: "accepted" } });
    expect(acc.json.data.quote.display_status).toBe("accepted");
    const [c1, c2] = await Promise.all([call(convertRoute.POST, ta, { method: "POST", id }), call(convertRoute.POST, ta, { method: "POST", id })]);
    expect(c1.status).toBe(200);
    expect(c2.json.data.invoice_id).toBe(c1.json.data.invoice_id);
    const inv = await call(invoiceRoute.GET, ta, { id: c1.json.data.invoice_id });
    expect(inv.json.data.invoice).toMatchObject({ lifecycle_status: "draft", total_minor: 212750 });
    expect((await call(quoteRoute.GET, ta, { id })).json.data.quote.display_status).toBe("converted");
  });

  it("rejects an invalid decision and keeps tenants apart", async () => {
    const id = await issued();
    expect((await call(decisionRoute.POST, ta, { method: "POST", id, body: { decision: "maybe" } })).status).toBe(422);
    for (const [h, method, extra] of [
      [quoteRoute.GET, "GET", {}],
      [issueRoute.POST, "POST", {}],
      [decisionRoute.POST, "POST", { body: { decision: "declined" } }],
      [convertRoute.POST, "POST", {}],
      [pdfRoute.GET, "GET", {}],
      [emailsRoute.GET, "GET", {}],
      [sendRoute.POST, "POST", { body: { recipient_email: "x@example.com", idempotency_key: "tenant-key-1" } }],
    ] as const) {
      expect((await call(h, tb, { method, id, ...extra })).status).toBe(404);
    }
    const other = await call(quotes.GET, tb);
    expect(other.json.data.some((q: { id: string }) => q.id === id)).toBe(false);
  });
});

describe("quote PDF and email", () => {
  it("renders a finalised quote as a PDF and refuses drafts", async () => {
    expect((await call(pdfRoute.GET, ta, { id: await draft() })).status).toBe(409);
    const id = await issued({ kind: "estimate" });
    const res = await raw(pdfRoute.GET, ta, { id });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(/^inline; filename="QU-\d+\.pdf"$/);
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(bytes.toString("latin1")).toContain("GoogleSansFlex");
  });

  it("sends once per key with the mock provider and records history", async () => {
    const id = await issued();
    const payload = { recipient_email: "client@example.com", idempotency_key: "quote-send-key-1", message: "As discussed" };
    const s1 = await call(sendRoute.POST, ta, { method: "POST", id, body: payload });
    expect(s1.status).toBe(200);
    expect(s1.json.data).toMatchObject({ status: "accepted", duplicate: false });
    const s2 = await call(sendRoute.POST, ta, { method: "POST", id, body: payload });
    expect(s2.json.data).toMatchObject({ duplicate: true, event_id: s1.json.data.event_id });
    const ev = (await admin.from("quote_email_events").select("*").eq("quote_id", id)).data!;
    expect(ev).toHaveLength(1);
    expect((await call(emailsRoute.GET, ta, { id })).json.data).toHaveLength(1);
    expect((await call(quoteRoute.GET, ta, { id })).json.data.quote.display_status).toBe("sent");
  });

  it("records a provider failure without marking the quote sent", async () => {
    const id = await issued();
    const r = await call(sendRoute.POST, ta, { method: "POST", id, body: { recipient_email: "fail@example.com", idempotency_key: "quote-fail-key-1" } });
    expect(r.json.data.status).toBe("failed");
    expect((await call(quoteRoute.GET, ta, { id })).json.data.quote.delivery_status).toBe("failed");
  });

  it("refuses to send a draft and reports email as unavailable when disabled", async () => {
    const d = await draft();
    expect((await call(sendRoute.POST, ta, { method: "POST", id: d, body: { recipient_email: "c@example.com", idempotency_key: "draft-send-key" } })).status).toBe(409);
    process.env.EMAIL_PROVIDER = "disabled";
    try {
      const id = await issued();
      expect((await call(sendRoute.POST, ta, { method: "POST", id, body: { recipient_email: "c@example.com", idempotency_key: "disabled-key-1" } })).status).toBe(503);
    } finally {
      process.env.EMAIL_PROVIDER = "mock";
    }
  });
});
